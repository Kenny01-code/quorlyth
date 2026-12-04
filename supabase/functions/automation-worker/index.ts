import { createClient } from "npm:@supabase/supabase-js@2.45.0";

type AnyRecord = Record<string, any>;
type WorkflowRunStatus = "running" | "success" | "failed" | "skipped";

const MAX_WORKFLOW_ACTIONS = 128;
const MAX_WORKFLOW_WEBHOOKS = 3;
const MAX_WORKFLOW_PUBLISH_ACTIONS = 3;

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const db = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (body: AnyRecord, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function safeSegment(value: unknown) {
  return String(value ?? "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
}

async function stableId(value: string) {
  const bytes = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
  );
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

async function getDoc(path: string) {
  const { data, error } = await db.from("docs").select("data").eq("path", path).maybeSingle();
  if (error) throw error;
  return (data?.data ?? null) as AnyRecord | null;
}

async function saveDoc(path: string, data: AnyRecord) {
  const { error } = await db.from("docs").upsert({
    path,
    data,
    updated_at: new Date().toISOString(),
  }, { onConflict: "path" });
  if (error) throw error;
}

async function createDocOnce(path: string, data: AnyRecord) {
  const { data: existing, error: readError } = await db.from("docs").select("path").eq("path", path).maybeSingle();
  if (readError) throw readError;
  if (existing) return false;

  const { error } = await db.from("docs").insert({ path, data });
  if (error && error.code !== "23505") throw error;
  return !error;
}

function graphFor(workflow: AnyRecord) {
  const nodes = Array.isArray(workflow.nodes) ? workflow.nodes : [];
  const edges = Array.isArray(workflow.edges) ? workflow.edges : [];
  if (nodes.some((node: AnyRecord) => node?.type === "trigger") && Array.isArray(workflow.edges)) {
    return { nodes, edges };
  }

  const triggerId = ("legacy_" + workflow.id + "_trigger").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 170);
  const conditionId = ("legacy_" + workflow.id + "_condition").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 170);
  const builtNodes: AnyRecord[] = [{ id: triggerId, type: "trigger", trigger: workflow.trigger }];
  const builtEdges: AnyRecord[] = [];
  const hasCondition = Boolean(String(workflow.condition ?? "").trim());
  let previousId = triggerId;

  if (hasCondition) {
    builtNodes.push({
      id: conditionId,
      type: "condition",
      field: "text",
      operator: "contains",
      value: String(workflow.condition).trim(),
    });
    builtEdges.push({ id: "legacy-edge-trigger-condition", source: triggerId, target: conditionId, sourceHandle: "next" });
    previousId = conditionId;
  }

  const actions = Array.isArray(workflow.actions) ? workflow.actions : [];
  actions.forEach((action: AnyRecord, index: number) => {
    const id = String(action.id || ("legacy_" + workflow.id + "_action_" + index)).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 170);
    builtNodes.push({ id, type: "action", action: { ...action, id } });
    builtEdges.push({
      id: "legacy-edge-" + index,
      source: previousId,
      target: id,
      sourceHandle: hasCondition && index === 0 ? "true" : "next",
    });
    previousId = id;
  });

  return { nodes: builtNodes, edges: builtEdges };
}

function interpolate(template: unknown, workflow: AnyRecord, event: AnyRecord) {
  const payload = event.payload ?? {};
  const values: Record<string, string> = {
    "event.type": String(event.trigger_type ?? ""),
    "event.id": String(payload.id ?? ""),
    "event.title": String(payload.title || payload.summary || "Untitled event"),
    "event.body": String(payload.body || payload.summary || ""),
    "event.communityId": String(payload.communityId ?? ""),
    "event.projectId": String(payload.projectId ?? ""),
    "event.taskId": String(payload.taskId ?? ""),
    "event.entityType": String(payload.entityType ?? ""),
    "event.deadline": payload.deadlineAt ? new Date(Number(payload.deadlineAt)).toLocaleString() : "",
    "event.deadlineAt": String(payload.deadlineAt ?? ""),
    "workflow.name": String(workflow.name ?? "Automation"),
  };
  return String(template ?? "").replace(/\{\{\s*([a-zA-Z.]+)\s*\}\}/g, (_whole, key: string) => values[key] ?? _whole).trim();
}

function conditionMatches(node: AnyRecord, event: AnyRecord) {
  const payload = event.payload ?? {};
  let actual = "";
  if (node.field === "title") actual = String(payload.title ?? "");
  else if (node.field === "body") actual = String(payload.body ?? "");
  else if (node.field === "summary") actual = String(payload.summary ?? "");
  else if (node.field === "event.type") actual = String(event.trigger_type ?? "");
  else if (node.field === "event.entityType") actual = String(payload.entityType ?? "");
  else actual = [payload.title, payload.summary, payload.body, event.trigger_type].filter(Boolean).join(" ");

  actual = actual.trim().toLocaleLowerCase();
  const expected = String(node.value ?? "").trim().toLocaleLowerCase();
  if (!expected) return false;
  if (node.operator === "equals") return actual === expected;
  if (node.operator === "not_contains") return !actual.includes(expected);
  if (node.operator === "starts_with") return actual.startsWith(expected);
  return actual.includes(expected);
}


function isPublicIpv4Address(raw: string) {
  const parts = raw.split(".").map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a,b,c] = parts;
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && (b === 0 || b === 168)) return false;
  if (a === 192 && b === 0 && c === 2) return false;
  if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

function ipv6Groups(raw: string): number[] | null {
  let value = raw.toLowerCase().split("%")[0];
  if (value.includes(".")) {
    const lastColon = value.lastIndexOf(":");
    if (lastColon < 0) return null;
    const ipv4 = value.slice(lastColon + 1).split(".").map(Number);
    if (ipv4.length !== 4 || ipv4.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return null;
    const high = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const low = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    value = value.slice(0,lastColon + 1) + high + ":" + low;
  }
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  if (left.concat(right).some(group => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 && missing !== 0) return null;
  if (halves.length === 2 && missing < 1) return null;
  const groups = [...left, ...Array(Math.max(0,missing)).fill("0"), ...right].map(group => parseInt(group,16));
  return groups.length === 8 ? groups : null;
}

function isPublicIpAddress(raw: string) {
  if (raw.includes(":")) {
    const groups = ipv6Groups(raw);
    if (!groups) return false;
    if (groups.every(value => value === 0)) return false;
    if (groups.slice(0,7).every(value => value === 0) && groups[7] === 1) return false;
    const first = groups[0];
    if ((first & 0xfe00) === 0xfc00) return false; // unique-local
    if ((first & 0xffc0) === 0xfe80) return false; // link-local
    if ((first & 0xff00) === 0xff00) return false; // multicast
    if (first === 0x2001 && groups[1] === 0x0db8) return false; // documentation
    if (first === 0x2001 && groups[1] === 0x0000) return false; // Teredo
    if (first === 0x2002) return false; // 6to4
    const mapped = groups.slice(0,5).every(value => value === 0) && (groups[5] === 0xffff || groups[5] === 0);
    if (mapped) {
      const ipv4 = [
        groups[6] >> 8, groups[6] & 255, groups[7] >> 8, groups[7] & 255,
      ].join(".");
      return isPublicIpv4Address(ipv4);
    }
    return true;
  }
  return isPublicIpv4Address(raw);
}

async function assertPublicDnsResolution(host: string) {
  const [ipv4, ipv6] = await Promise.all([
    Deno.resolveDns(host,"A").catch(() => [] as string[]),
    Deno.resolveDns(host,"AAAA").catch(() => [] as string[]),
  ]);
  const addresses = [...ipv4,...ipv6];
  if (!addresses.length || addresses.some(address => !isPublicIpAddress(address))) {
    throw new Error("This service address does not resolve exclusively to public internet addresses.");
  }
}

async function assertSafeApiBase(raw: string) {
  let target: URL;
  try { target = new URL(raw); } catch { throw new Error("The saved API connection has an invalid address."); }
  const host = target.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (target.protocol !== "https:" || target.username || target.password || !host.includes(".")
    || host.includes(":") || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)
    || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")
    || host.endsWith(".internal") || host.endsWith(".test") || host === "metadata.google.internal"
    || target.search || target.hash) {
    throw new Error("The saved API connection must use a public HTTPS service address.");
  }
  await assertPublicDnsResolution(host);
  return target;
}

async function assertSafeApiPath(baseRaw: string, pathRaw: string) {
  const base = await assertSafeApiBase(baseRaw);
  const path = String(pathRaw || "/").trim();
  if (!path.startsWith("/") || path.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(path)) {
    throw new Error("Use a path on the connected API service, not another website.");
  }
  const target = new URL(path, base);
  if (target.origin !== base.origin || target.protocol !== "https:") {
    throw new Error("This request must stay on the API address saved in this connection.");
  }
  return target;
}

async function readLimitedResponse(response: Response, limit = 65536) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    const part = value.subarray(0, Math.max(0, limit - size));
    chunks.push(part);
    size += part.byteLength;
    if (part.byteLength < value.byteLength || size >= limit) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(joined);
}

async function refreshOAuthAccessToken(ownerId: string, connectionId: string, currentToken: string) {
  const { data, error } = await db.rpc("get_social_automation_refresh_details", {
    p_user_id: ownerId,
    p_connection_id: connectionId,
  });
  if (error) throw new Error("Quorlyth could not check whether this connected account needs refreshing.");
  const detail = Array.isArray(data) ? data[0] : data;
  if (!detail) return currentToken;
  const expiresAt = detail.token_expires_at ? new Date(detail.token_expires_at).getTime() : 0;
  if (!expiresAt || expiresAt > Date.now() + 120000) return currentToken;
  const refreshToken = String(detail.refresh_token || "");
  if (!refreshToken) throw new Error("This " + String(detail.provider) + " account has expired. Reconnect it in Automations before running this workflow.");
  const clientId = String(detail.client_id || "");
  const clientSecret = String(detail.client_secret || "");
  if (!clientId || !clientSecret) throw new Error("The " + String(detail.provider) + " OAuth app is no longer configured. Ask the platform owner to check Settings.");

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  });
  const endpoint = detail.provider === "google" ? "https://oauth2.googleapis.com/token"
    : detail.provider === "slack" ? "https://slack.com/api/oauth.v2.access"
      : detail.provider === "github" ? "https://github.com/login/oauth/access_token"
        : "";
  if (!endpoint) throw new Error("This connected provider does not have an automation refresh flow.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        ...(detail.provider === "github" ? { Accept: "application/json" } : {}),
      },
      body,
    });
    const refreshed = await response.json().catch(() => ({})) as AnyRecord;
    if (!response.ok || !refreshed.access_token || refreshed.ok === false) {
      throw new Error("The " + String(detail.provider) + " account could not be refreshed. Reconnect it in Automations.");
    }
    const tokenExpiry = refreshed.expires_in
      ? new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString()
      : null;
    const refreshExpiry = refreshed.refresh_token_expires_in
      ? new Date(Date.now() + Number(refreshed.refresh_token_expires_in) * 1000).toISOString()
      : detail.refresh_token_expires_at || null;
    const { error: saveError } = await db.rpc("save_social_automation_refreshed_tokens", {
      p_user_id: ownerId,
      p_connection_id: connectionId,
      p_access_token: refreshed.access_token,
      p_refresh_token: refreshed.refresh_token || refreshToken,
      p_token_expires_at: tokenExpiry,
      p_refresh_token_expires_at: refreshExpiry,
    });
    if (saveError) throw new Error("The refreshed provider token could not be saved securely.");
    return String(refreshed.access_token);
  } finally {
    clearTimeout(timeout);
  }
}

async function sendNativeConnectedMessage(
  ownerId: string,
  workflow: AnyRecord,
  event: AnyRecord,
  action: AnyRecord,
  nodeId: string,
  connectionId: string,
) {
  const { data: credential, error } = await db.rpc("get_automation_api_connection", {
    p_user_id: ownerId,
    p_connection_id: connectionId,
  });
  if (error) throw new Error("Quorlyth could not load this connected account.");
  const row = Array.isArray(credential) ? credential[0] : credential;
  if (!row?.decrypted_secret) throw new Error("This connected account is no longer available.");
  const { data: details, error: detailsError } = await db.rpc("get_social_automation_refresh_details", {
    p_user_id: ownerId,
    p_connection_id: connectionId,
  });
  if (detailsError) throw new Error("Quorlyth could not verify the connected account type.");
  const detail = Array.isArray(details) ? details[0] : details;
  if (!detail) throw new Error("Choose a native Google or Slack account, not a custom API connection.");
  const accessToken = await refreshOAuthAccessToken(ownerId, connectionId, String(row.decrypted_secret));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    if (action.nativeAction === "slack_message") {
      if (detail.provider !== "slack") throw new Error("Choose a connected Slack workspace for this message.");
      const requested = interpolate(action.nativeChannel || "", workflow, event).replace(/^#/, "").trim().toLowerCase();
      const message = interpolate(action.message || "{{event.title}}", workflow, event).slice(0, 4000);
      if (!requested) throw new Error("Choose the Slack channel for this message.");
      if (!message) throw new Error("Write a message before sending it to Slack.");
      let cursor = "";
      let channelId = "";
      for (let page = 0; page < 4 && !channelId; page++) {
        const query = new URL("https://slack.com/api/conversations.list");
        query.searchParams.set("limit", "200");
        query.searchParams.set("types", "public_channel,private_channel");
        if (cursor) query.searchParams.set("cursor", cursor);
        const response = await fetch(query.toString(), {
          headers: { Authorization: "Bearer " + accessToken, Accept: "application/json" },
          signal: controller.signal,
          redirect: "error",
        });
        const payload = await response.json().catch(() => ({})) as AnyRecord;
        if (!response.ok || payload.ok !== true) throw new Error(String(payload.error || "Slack could not list channels for this workspace."));
        const channels = Array.isArray(payload.channels) ? payload.channels : [];
        const match = channels.find((channel: AnyRecord) =>
          String(channel.name || "").toLowerCase() === requested
          || String(channel.id || "").toLowerCase() === requested
        );
        if (match) channelId = String(match.id);
        cursor = String(payload.response_metadata?.next_cursor || "");
        if (!cursor) break;
      }
      if (!channelId) throw new Error("Slack could not find #" + requested + ". Check the channel name and make sure the bot has access to it.");
      const response = await fetch("https://slack.com/api/chat.postMessage", {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
        signal: controller.signal,
        redirect: "error",
        body: JSON.stringify({ channel: channelId, text: message }),
      });
      const result = await response.json().catch(() => ({})) as AnyRecord;
      if (!response.ok || result.ok !== true) throw new Error("Slack could not send the message: " + String(result.error || response.statusText));
      return "Sent a Slack message to #" + requested + ".";
    }
    if (action.nativeAction === "gmail_email") {
      if (detail.provider !== "google") throw new Error("Choose a connected Google account for this email.");
      const recipients = interpolate(action.emailTo || "", workflow, event).split(/[;,\\n]+/).map((value: string) => value.trim()).filter(Boolean);
      if (!recipients.length || recipients.length > 20 || recipients.some((value: string) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
        throw new Error("Add between 1 and 20 valid email addresses.");
      }
      const subject = interpolate(action.emailSubject || "{{event.title}}", workflow, event).replace(/[\r\n]/g, " ").slice(0, 250);
      const messageBody = interpolate(action.emailBody || "{{event.body}}", workflow, event).slice(0, 20000);
      if (!subject || !messageBody) throw new Error("Add an email subject and message.");
      const mime = [
        "To: undisclosed-recipients:;",
        "Bcc: " + recipients.join(", "),
        "Subject: " + subject.replace(/[\r\n]/g, ""),
        "MIME-Version: 1.0",
        "Content-Type: text/plain; charset=UTF-8",
        "Content-Transfer-Encoding: 8bit",
        "",
        messageBody,
      ].join("\r\n");
      const bytes = new TextEncoder().encode(mime);
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const raw = btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
      const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
        signal: controller.signal,
        redirect: "error",
        body: JSON.stringify({ raw }),
      });
      const result = await response.json().catch(() => ({})) as AnyRecord;
      if (!response.ok || !result.id) throw new Error("Gmail could not send the email: " + String(result.error?.message || response.statusText));
      return "Sent the email to " + recipients.length + " recipient" + (recipients.length === 1 ? "" : "s") + ".";
    }
    throw new Error("Choose a supported native message action.");
  } finally {
    clearTimeout(timeout);
  }
}

async function runConnectedApiRequest(
  ownerId: string,
  workflow: AnyRecord,
  event: AnyRecord,
  action: AnyRecord,
  nodeId: string,
) {
  const connectionId = String(action.connectionId || "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(connectionId)) throw new Error("Choose a valid saved API connection.");
  const { data, error } = await db.rpc("get_automation_api_connection", {
    p_user_id: ownerId,
    p_connection_id: connectionId,
  });
  if (error) throw new Error("Quorlyth could not load this encrypted API connection.");
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.decrypted_secret || !row?.base_url) throw new Error("This API connection is no longer available. Reconnect it in Automations.");

  if (action.nativeAction === "slack_message" || action.nativeAction === "gmail_email") {
    return await sendNativeConnectedMessage(ownerId,workflow,event,action,nodeId,connectionId);
  }
  const method = String(action.httpMethod || "GET").toUpperCase();
  if (!["GET","POST","PUT","PATCH","DELETE"].includes(method)) throw new Error("Choose a supported API request method.");
  const target = await assertSafeApiPath(String(row.base_url), String(action.httpPath || "/"));
  const headerName = String(row.auth_header_name || "Authorization").trim();
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,80}$/.test(headerName)
    || ["host","content-length","cookie","set-cookie","connection","transfer-encoding","proxy-authorization","upgrade"].includes(headerName.toLowerCase())) {
    throw new Error("The saved API connection has an invalid authentication header.");
  }
  const secret = await refreshOAuthAccessToken(ownerId,connectionId,String(row.decrypted_secret));
  const prefix = String(row.auth_prefix || "");
  if (!secret || /[\r\n]/.test(secret) || /[\r\n]/.test(prefix)) throw new Error("The saved API credential contains invalid header characters.");

  const values: Record<string, string> = {
    "event.type": String(event.trigger_type || ""),
    "event.id": String(event.payload?.id || ""),
    "event.title": String(event.payload?.title || event.payload?.summary || "Untitled event"),
    "event.body": String(event.payload?.body || event.payload?.summary || ""),
    "event.communityId": String(event.payload?.communityId || ""),
    "event.projectId": String(event.payload?.projectId || ""),
    "event.taskId": String(event.payload?.taskId || ""),
    "event.entityType": String(event.payload?.entityType || ""),
    "workflow.name": String(workflow.name || "Automation"),
  };
  const interpolateValue = (value: unknown) => String(value ?? "").replace(/\{\{\s*([a-zA-Z.]+)\s*\}\}/g, (whole, key: string) => values[key] ?? whole).trim();
  if (action.nativeAction === "linear_create_issue" || action.nativeAction === "linear_update_issue") {
    if (new URL(String(row.base_url)).hostname.toLowerCase() !== "api.linear.app") {
      throw new Error("Choose the saved Linear connection for this action.");
    }
    if (headerName.toLowerCase() !== "authorization" || prefix !== "") {
      throw new Error("Linear personal API keys must use the Authorization header with no token prefix. Reconnect Linear with its preset.");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const linearQuery = async (query: string, variables: AnyRecord = {}) => {
        const response = await fetch("https://api.linear.app/graphql", {
          method: "POST",
          redirect: "error",
          signal: controller.signal,
          headers: { Authorization: secret, "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ query, variables }),
        });
        const responseText = await readLimitedResponse(response);
        let payload: AnyRecord;
        try { payload = JSON.parse(responseText || "{}") as AnyRecord; }
        catch { throw new Error("Linear returned an unreadable response."); }
        if (!response.ok) throw new Error("Linear returned HTTP " + response.status + " " + response.statusText + ".");
        const errors = Array.isArray(payload.errors) ? payload.errors as AnyRecord[] : [];
        if (errors.length) throw new Error("Linear: " + String(errors[0].message || "GraphQL request failed.").slice(0, 240));
        if (!payload.data || typeof payload.data !== "object") throw new Error("Linear did not return a usable GraphQL result.");
        return payload.data as AnyRecord;
      };

      let issue: AnyRecord;
      let statusText: string;
      if (action.nativeAction === "linear_create_issue") {
        const title = interpolateValue(action.linearIssueTitle || "{{event.title}}").slice(0, 250);
        const description = interpolateValue(action.linearIssueDescription || "{{event.body}}").slice(0, 12000);
        const requestedTeam = interpolateValue(action.linearTeamName || "Quorlyth").slice(0, 80) || "Quorlyth";
        if (!title) throw new Error("Add an issue title before creating a Linear issue.");
        const teamData = await linearQuery("query QuorlythTeams { teams { nodes { id name key } } }");
        const teamsRoot = teamData.teams && typeof teamData.teams === "object" ? teamData.teams as AnyRecord : {};
        const teams = Array.isArray(teamsRoot.nodes) ? teamsRoot.nodes as AnyRecord[] : [];
        const team = teams.find(item =>
          String(item.name || "").toLowerCase() === requestedTeam.toLowerCase()
          || String(item.key || "").toLowerCase() === requestedTeam.toLowerCase()
        ) || (teams.length === 1 ? teams[0] : null);
        if (!team?.id) {
          const available = teams.map(item => String(item.name || item.key || "")).filter(Boolean).slice(0, 8).join(", ");
          throw new Error(teams.length
            ? "Linear could not match team “" + requestedTeam + "”. Available to this API key: " + available + "."
            : "No Linear teams are available to this API key. Check its team access.");
        }
        const created = await linearQuery(
          "mutation QuorlythCreateIssue($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier title url } } }",
          { input: { teamId: String(team.id), title, ...(description ? { description } : {}) } },
        );
        const result = created.issueCreate && typeof created.issueCreate === "object" ? created.issueCreate as AnyRecord : {};
        issue = result.issue && typeof result.issue === "object" ? result.issue as AnyRecord : {};
        if (result.success !== true || !issue.identifier) throw new Error("Linear did not confirm that the issue was created.");
        statusText = "Created " + String(issue.identifier);
      } else {
        const issueId = interpolateValue(action.linearIssueId || "").slice(0, 100);
        const title = interpolateValue(action.linearIssueTitle || "").slice(0, 250);
        const description = interpolateValue(action.linearIssueDescription || "").slice(0, 12000);
        if (!issueId) throw new Error("Enter a Linear issue ID or identifier, such as QUO-12.");
        const update: AnyRecord = {};
        if (title) update.title = title;
        if (description) update.description = description;
        if (!Object.keys(update).length) throw new Error("Add a new title or description before updating this issue.");
        const updated = await linearQuery(
          "mutation QuorlythUpdateIssue($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { id identifier title url } } }",
          { id: issueId, input: update },
        );
        const result = updated.issueUpdate && typeof updated.issueUpdate === "object" ? updated.issueUpdate as AnyRecord : {};
        issue = result.issue && typeof result.issue === "object" ? result.issue as AnyRecord : {};
        if (result.success !== true || !issue.identifier) throw new Error("Linear did not confirm that the issue was updated.");
        statusText = "Updated " + String(issue.identifier);
      }

      const { error: touchError } = await db.rpc("touch_automation_api_connection", {
        p_user_id: ownerId,
        p_connection_id: connectionId,
      });
      if (touchError) console.warn("Linear connection usage timestamp could not be updated.");
      return statusText + " successfully" + (issue.url ? ": " + String(issue.url) : ".");
    } finally {
      clearTimeout(timeout);
    }
  }
  const bodyText = interpolateValue(action.httpBody);
  let body: string | undefined;
  if (bodyText && ["POST","PUT","PATCH"].includes(method)) {
    try { body = JSON.stringify(JSON.parse(bodyText)); }
    catch { throw new Error("The API request body must contain valid JSON."); }
    if (new TextEncoder().encode(body).byteLength > 65536) throw new Error("The API request body must be 64 KB or smaller.");
  }

  const actionKey = await stableId(String(workflow.id) + ":" + String(event.id) + ":" + nodeId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(target.toString(), {
      method,
      redirect: "error",
      signal: controller.signal,
      headers: {
        "Accept": "application/json, text/plain, */*",
        "Content-Type": "application/json",
        [headerName]: prefix + secret,
        "Idempotency-Key": actionKey,
        "X-Quorlyth-Workflow": String(workflow.id || ""),
        "X-Quorlyth-Event": String(event.trigger_type || ""),
      },
      ...(body ? { body } : {}),
    });
    const responseText = await readLimitedResponse(response);
    const contentType = response.headers.get("content-type") || "";
    if (!response.ok) throw new Error((String(row.name || "Connected service")) + " returned HTTP " + response.status + " " + response.statusText + (responseText ? ": " + responseText.slice(0,220) : "."));
    if (contentType.includes("json") && responseText) {
      let apiResult: AnyRecord | null = null;
      try { apiResult = JSON.parse(responseText) as AnyRecord; } catch { /* Some APIs label plain-text errors as JSON. */ }
      if (apiResult && (apiResult.ok === false || apiResult.success === false)) {
        throw new Error(String(apiResult.error || apiResult.message || "The connected service rejected this request.").slice(0,220));
      }
    }
    const { error: touchError } = await db.rpc("touch_automation_api_connection", {
      p_user_id: ownerId,
      p_connection_id: connectionId,
    });
    if (touchError) console.warn("API connection usage timestamp could not be updated.");
    let responseSummary = "HTTP " + response.status;
    if (contentType.includes("json") && responseText) {
      try {
        const parsed = JSON.parse(responseText);
        if (parsed && typeof parsed === "object") responseSummary += " · JSON response received";
      } catch { responseSummary += " · response received"; }
    } else if (responseText) responseSummary += " · response received";
    if (responseText.length >= 65536) responseSummary += " · response truncated for safety";
    return String(row.name || "Connected service") + " accepted the " + method + " request (" + responseSummary + ").";
  } finally {
    clearTimeout(timeout);
  }
}

async function runTeamMessage(ownerId: string, workflow: AnyRecord, event: AnyRecord, action: AnyRecord, nodeId: string) {
  const projectId = String(action.projectId || "").trim();
  if (!projectId) throw new Error("Choose a project before sending a team message.");
  const message = interpolate(action.message || "{{workflow.name}}: {{event.title}}", workflow, event).slice(0, 320);
  if (!message) throw new Error("Write a message for the project team.");
  const { data, error } = await db.rpc("send_automation_project_message", {
    p_owner_id: ownerId,
    p_project_id: projectId,
    p_workflow_id: String(workflow.id || ""),
    p_event_id: String(event.id || "") + ":" + nodeId,
    p_message: message,
    p_recipient_ids: Array.isArray(action.recipientIds) && action.recipientIds.length ? action.recipientIds : [],
  });
  if (error) throw new Error(error.message || "Could not send the project message.");
  const result = (data || {}) as AnyRecord;
  return "Delivered the project announcement to " + Number(result.sent || 0) + " active project members.";
}

function assertSafeWebhook(raw: string) {
  let target: URL;
  try {
    target = new URL(raw);
  } catch {
    throw new Error("Enter a valid HTTPS webhook URL.");
  }
  const host = target.hostname.toLowerCase();
  if (
    target.protocol !== "https:" ||
    target.username ||
    target.password ||
    !host.includes(".") ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    host.includes(":") ||
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)
  ) {
    throw new Error("Webhook URLs must use a public HTTPS hostname.");
  }
  return target;
}

async function runAction(
  workflow: AnyRecord,
  ownerId: string,
  event: AnyRecord,
  action: AnyRecord,
  nodeId: string,
  runId: string,
) {
  const actionKey = await stableId(workflow.id + ":" + event.id + ":" + nodeId);
  const at = Date.now();

  if (action.type === "notify") {
    const message = interpolate(
      action.message || "{{workflow.name}} finished for {{event.title}}",
      workflow,
      event,
    ).slice(0, 1000) || String(workflow.name || "Automation") + " ran successfully.";
    const noticeId = "auto_" + actionKey;
    await createDocOnce("data/users/" + ownerId + "/automation-notifications/" + noticeId, {
      id: noticeId,
      userId: ownerId,
      workflowId: workflow.id,
      workflowName: String(workflow.name || "Automation"),
      eventType: event.trigger_type,
      title: String(workflow.name || "Automation").slice(0, 120),
      message,
      at,
      read: false,
      automationRunId: runId,
    });
    return "Saved a notification to your Quorlyth automation inbox.";
  }

  if (action.type === "create_task") {
    const projectId = String(action.projectId || "").trim();
    if (!projectId) throw new Error("Choose a workspace for the task action.");

    const { data: allowed, error: permissionError } = await db.rpc("automation_user_can_create_task", {
      p_user_id: ownerId,
      p_project_id: projectId,
    });
    if (permissionError) throw permissionError;
    if (allowed !== true) throw new Error("This workflow owner no longer has task-management access to the selected workspace.");

    const title = interpolate(action.taskTitle || "Follow up: {{event.title}}", workflow, event).slice(0, 140);
    if (title.length < 2) throw new Error("Give the generated task a title.");
    const description = interpolate(
      action.taskDescription || "Created by {{workflow.name}}.\n\nContext: {{event.body}}",
      workflow,
      event,
    ).slice(0, 2000);
    const acceptanceCriteria = interpolate(action.acceptanceCriteria || "", workflow, event).slice(0, 1000);
    const taskId = "auto_" + actionKey;

    await createDocOnce("standaloneTasks/" + taskId, {
      id: taskId,
      projectId,
      title,
      description,
      acceptanceCriteria,
      status: "todo",
      createdBy: ownerId,
      at,
      updatedAt: at,
      dueAt: null,
      assigneeId: null,
      automationWorkflowId: workflow.id,
      automationRunId: runId,
    });
    return "Created \"" + title + "\" in the selected workspace.";
  }

  if (action.type === "publish_social") {
    const connectionId = String(action.connectionId || "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(connectionId)) throw new Error("Choose a valid connected social account.");
    const caption = interpolate(action.text || "", workflow, event).slice(0, 3000);
    if (!caption) throw new Error("Write the social post text before publishing.");
    const mediaUrl = String(action.mediaUrl || "").trim();
    const boardId = String(action.boardId || "").trim();
    const provider = String(action.provider || "").trim();
    if (provider === "instagram" || provider === "pinterest") {
      let parsed: URL;
      try { parsed = new URL(mediaUrl); } catch { throw new Error("Instagram and Pinterest require a valid public HTTPS image URL."); }
      const host = parsed.hostname.toLowerCase();
      if (parsed.protocol !== "https:" || parsed.username || parsed.password || !host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
        throw new Error("Instagram and Pinterest require a public HTTPS image URL.");
      }
    }
    if (provider === "pinterest" && !boardId) throw new Error("Choose a Pinterest board before publishing.");
    if (!supabaseUrl || !serviceRoleKey) throw new Error("Server-side social publishing is not configured.");
    const publicationPath = "data/users/" + ownerId + "/automation-publications/" + actionKey;
    const existingPublication = await getDoc(publicationPath);
    if (existingPublication?.status === "published") {
      return "Already published to " + String(existingPublication.accountName || "the connected account") + (existingPublication.postUrl ? ": " + existingPublication.postUrl : ".");
    }
    if (existingPublication) {
      throw new Error("Quorlyth stopped a repeat publish because the previous result is still " + String(existingPublication.status || "unknown") + ". Check the social account before retrying to avoid a duplicate post.");
    }
    const claimed = await createDocOnce(publicationPath, {
      status: "publishing",
      workflowId: workflow.id,
      workflowName: String(workflow.name || "Automation"),
      actionId: nodeId,
      eventId: event.id,
      provider,
      startedAt: at,
    });
    if (!claimed) {
      const concurrent = await getDoc(publicationPath);
      if (concurrent?.status === "published") return "Already published to " + String(concurrent.accountName || "the connected account") + (concurrent.postUrl ? ": " + concurrent.postUrl : ".");
      throw new Error("A publish for this event is already in progress. Quorlyth will not send a duplicate post.");
    }
    try {
      const response = await fetch(supabaseUrl.replace(/\/+$/, "") + "/functions/v1/social-accounts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": serviceRoleKey,
          "Authorization": "Bearer " + serviceRoleKey,
        },
        body: JSON.stringify({
          action: "publishAutomation",
          ownerId,
          connectionId,
          text: caption,
          link: interpolate(action.link || "", workflow, event).slice(0, 1500),
          mediaUrl,
          boardId,
          title: interpolate(action.title || "", workflow, event).slice(0, 100),
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.ok !== true) throw new Error(String(result?.error || "The connected social platform did not accept this post.").slice(0, 400));
      await saveDoc(publicationPath, {
        status: "published",
        workflowId: workflow.id,
        workflowName: String(workflow.name || "Automation"),
        actionId: nodeId,
        eventId: event.id,
        provider: result.provider || provider,
        accountName: result.accountName || "",
        postId: result.postId || "",
        postUrl: result.postUrl || "",
        publishedAt: Date.now(),
      });
      return "Published to " + String(result.accountName || result.provider || "the connected social account") + (result.postUrl ? ": " + result.postUrl : ".");
    } catch (error) {
      await saveDoc(publicationPath, {
        status: "failed",
        workflowId: workflow.id,
        actionId: nodeId,
        eventId: event.id,
        provider,
        error: error instanceof Error ? error.message.slice(0, 400) : "Publishing failed. Check the connected account before retrying.",
        finishedAt: Date.now(),
      });
      throw error;
    }
  }

  if (action.type === "webhook") {
    const target = assertSafeWebhook(String(action.url || "").trim());
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(target.toString(), {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json, text/plain, */*",
          "Idempotency-Key": actionKey,
          "X-Quorlyth-Event": String(event.trigger_type || ""),
        },
        body: JSON.stringify({
          event: {
            type: event.trigger_type,
            id: event.payload?.id || null,
            title: event.payload?.title || null,
            summary: event.payload?.summary || event.payload?.body || null,
            communityId: event.payload?.communityId || null,
            projectId: event.payload?.projectId || null,
            at: event.payload?.at || at,
          },
          workflow: { id: workflow.id, name: workflow.name },
          sentAt: at,
        }),
      });
      if (!response.ok) throw new Error("Webhook endpoint responded with HTTP " + response.status + ".");
      return "Webhook accepted the request (HTTP " + response.status + ").";
    } finally {
      clearTimeout(timeout);
    }
  }

  if (action.type === "http_request") {
    return await runConnectedApiRequest(ownerId, workflow, event, action, nodeId);
  }
  if (action.type === "send_team_message") {
    return await runTeamMessage(ownerId, workflow, event, action, nodeId);
  }

  throw new Error("This workflow contains an unsupported action.");
}

async function executeWorkflow(workflow: AnyRecord, ownerId: string, event: AnyRecord) {
  const workflowId = String(workflow.id || "");
  const { nodes, edges } = graphFor(workflow);
  const actionNodes = nodes.filter((node: AnyRecord) => node?.type === "action");
  const webhookNodes = actionNodes.filter((node: AnyRecord) => node?.action?.type === "webhook");
  const publishNodes = actionNodes.filter((node: AnyRecord) => node?.action?.type === "publish_social");
  const apiNodes = actionNodes.filter((node: AnyRecord) => node?.action?.type === "http_request");
  const teamMessageNodes = actionNodes.filter((node: AnyRecord) => node?.action?.type === "send_team_message");
  if (actionNodes.length > MAX_WORKFLOW_ACTIONS || nodes.length > MAX_WORKFLOW_ACTIONS + 2 || edges.length > MAX_WORKFLOW_ACTIONS + 1) {
    throw new Error("This workflow exceeds the server action-step limit. Reduce it to 128 action steps or fewer.");
  }
  if (webhookNodes.length > MAX_WORKFLOW_WEBHOOKS) {
    throw new Error("This workflow exceeds the server webhook limit. Use no more than 3 webhook actions per workflow.");
  }
  if (publishNodes.length > MAX_WORKFLOW_PUBLISH_ACTIONS) {
    throw new Error("This workflow exceeds the server social publishing limit. Use no more than 3 social publishing actions per workflow.");
  }
  if (apiNodes.length > 10) throw new Error("This workflow exceeds the server connected API request limit of 10.");
  if (teamMessageNodes.length > 5) throw new Error("This workflow exceeds the server team messaging limit of 5.");
  const runDocId = [workflowId, event.trigger_type, event.id].map(safeSegment).filter(Boolean).join("--").slice(0, 180);
  const runPath = "data/users/" + ownerId + "/automation-runs/" + runDocId;
  const workflowPath = "data/users/" + ownerId + "/automations/" + workflowId;
  const existing = await getDoc(runPath);
  if (existing?.status === "success") return { status: "success", skipped: true };

  const runId = workflowId + ":" + event.trigger_type + ":" + event.id;
  const startedAt = Number(existing?.startedAt) || Date.now();
  let steps: AnyRecord[] = Array.isArray(existing?.steps) ? existing.steps.map((step: AnyRecord) => ({ ...step })) : [];
  let errorMessage = "";

  const makeRun = (status: WorkflowRunStatus) => ({
    id: runId,
    trigger: event.trigger_type,
    status,
    startedAt,
    finishedAt: status === "running" ? 0 : Date.now(),
    steps: steps.map((step) => ({ ...step })),
    eventTitle: String(event.payload?.title || event.payload?.summary || ""),
    ...(errorMessage ? { error: errorMessage } : {}),
  });

  const saveRun = async (status: WorkflowRunStatus) => {
    const run = makeRun(status);
    await saveDoc(runPath, {
      ...run,
      workflowId,
      workflowName: String(workflow.name || "Automation"),
      updatedAt: Date.now(),
    });
    return run;
  };

  const mark = async (node: AnyRecord, status: string, detail: string) => {
    const index = steps.findIndex((step) => step.id === node.id);
    const current = index >= 0 ? steps[index] : null;
    if (current?.status === "success" && status !== "failed") return;
    const step = {
      id: String(node.id),
      nodeId: String(node.id),
      title: node.type === "trigger" ? "Event received"
        : node.type === "condition" ? "Evaluate decision"
        : String(node.action?.title || node.action?.type || "Run action"),
      status,
      detail,
      at: Date.now(),
    };
    if (index >= 0) steps[index] = step;
    else steps.push(step);
    await saveRun("running");
  };

  const byId = new Map<string, AnyRecord>(nodes.map((node: AnyRecord) => [String(node.id), node]));
  const trigger = nodes.find((node: AnyRecord) => node.type === "trigger");
  if (!trigger) throw new Error("This workflow has no trigger node.");

  await mark(trigger, "success", "Event received: " + event.trigger_type);
  let nextEdge = edges.find((edge: AnyRecord) => edge.source === trigger.id && edge.sourceHandle === "next");
  const condition = nodes.find((node: AnyRecord) => node.type === "condition");
  if (condition && nextEdge?.target === condition.id) {
    const matched = conditionMatches(condition, event);
    await mark(condition, "success", matched
      ? "Condition matched. Following the true route."
      : "Condition did not match. Following the false route.");
    nextEdge = edges.find((edge: AnyRecord) =>
      edge.source === condition.id && edge.sourceHandle === (matched ? "true" : "false")
    );
  }

  let currentId = String(nextEdge?.target || "");
  const visited = new Set<string>();
  while (currentId) {
    if (visited.has(currentId)) throw new Error("A workflow loop was detected. The run was stopped safely.");
    visited.add(currentId);
    const node = byId.get(currentId);
    if (!node) throw new Error("A connected workflow node could not be found.");
    if (node.type !== "action") throw new Error("This connection does not lead to an executable action.");

    const savedStep = steps.find((step) => step.id === node.id && step.status === "success");
    if (!savedStep) {
      await mark(node, "running", "Executing " + String(node.action?.title || node.action?.type || "action") + "…");
      try {
        const detail = await runAction(workflow, ownerId, event, node.action || {}, String(node.id), runId);
        await mark(node, "success", detail);
      } catch (error) {
        errorMessage = error instanceof Error ? error.message.slice(0, 400) : "This action failed.";
        await mark(node, "failed", errorMessage);
        const failedRun = await saveRun("failed");
        await db.rpc("append_automation_workflow_run", {
          p_user_id: ownerId,
          p_workflow_id: workflowId,
          p_run: failedRun,
        });
        throw new Error(errorMessage);
      }
    }

    const following = edges.find((edge: AnyRecord) => edge.source === currentId && edge.sourceHandle === "next");
    currentId = String(following?.target || "");
  }

  const finalRun = await saveRun("success");
  const { error: historyError } = await db.rpc("append_automation_workflow_run", {
    p_user_id: ownerId,
    p_workflow_id: workflowId,
    p_run: finalRun,
  });
  if (historyError) throw historyError;
  return { status: "success", skipped: false };
}

async function processEvents() {
  // Time-based deadlines are discovered by the worker, not by a browser timer.
  // The database dispatcher deduplicates each source record + dueAt timestamp.
  const { data: deadlinesEnqueued, error: deadlineError } = await db.rpc(
    "enqueue_due_automation_events",
    { p_limit: 5 },
  );
  if (deadlineError) throw deadlineError;

  const { data: events, error: claimError } = await db.rpc("claim_automation_events", { p_limit: 5 });
  if (claimError) throw claimError;
  if (!Array.isArray(events) || events.length === 0) {
    return { processed: 0, succeeded: 0, retried: 0, deadlinesEnqueued: Number(deadlinesEnqueued || 0) };
  }

  const { data: workflowRows, error: workflowsError } = await db
    .from("docs")
    .select("path,data")
    .like("path", "data/users/%/automations/%")
    .limit(1000);
  if (workflowsError) throw workflowsError;

  const workflows = (workflowRows || []).flatMap((row: AnyRecord) => {
    const match = String(row.path || "").match(/^data\/users\/([^/]+)\/automations\/([^/]+)$/);
    if (!match || !row.data || row.data.status !== "active") return [];
    const id = String(row.data.id || match[2]);
    if (row.data.ownerId && row.data.ownerId !== match[1]) return [];
    return [{ path: row.path, ownerId: match[1], workflow: { ...row.data, id } }];
  });

  let succeeded = 0;
  let retried = 0;
  for (const event of events as AnyRecord[]) {
    const eventId = String(event.event_id || event.id || "");
    const normalizedEvent = { ...event, id: eventId };
    let eventError = "";
    try {
      if (!eventId) throw new Error("The queue returned an event without an ID.");
      const matching = workflows.filter((item) =>
        item.workflow.trigger === normalizedEvent.trigger_type &&
        normalizedEvent.trigger_type !== "manual"
      );

      for (const item of matching) {
        const { data: allowed, error: permissionError } = await db.rpc("automation_user_can_receive_event", {
          p_user_id: item.ownerId,
          p_trigger_type: normalizedEvent.trigger_type,
          p_source_path: normalizedEvent.source_path,
          p_payload: normalizedEvent.payload || {},
        });
        if (permissionError) throw permissionError;
        if (allowed !== true) continue;

        try {
          await executeWorkflow(item.workflow, item.ownerId, normalizedEvent);
        } catch (error) {
          eventError = error instanceof Error ? error.message.slice(0, 500) : "Workflow execution failed.";
        }
      }
    } catch (error) {
      eventError = error instanceof Error ? error.message.slice(0, 500) : "Automation event processing failed.";
    }

    const { error: completeError } = await db.rpc("complete_automation_event", {
      p_event_id: eventId,
      p_success: !eventError,
      p_error: eventError || null,
    });
    if (completeError) throw completeError;
    if (eventError) retried += 1;
    else succeeded += 1;
  }

  return { processed: events.length, succeeded, retried, deadlinesEnqueued: Number(deadlinesEnqueued || 0) };
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "Worker runtime is missing its Supabase configuration." }, 500);

  const bearer = request.headers.get("authorization") || "";
  const token = bearer.match(/^Bearer\s+(.+)$/i)?.[1] || "";
  if (!token) return json({ error: "Unauthorized" }, 401);

  const { data: authorized, error: authError } = await db.rpc("verify_automation_worker_token", {
    p_token: token,
  });
  if (authError || authorized !== true) return json({ error: "Unauthorized" }, 401);

  try {
    const result = await processEvents();
    return json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Automation worker failed.";
    console.error("Quorlyth automation worker error:", message);
    return json({ ok: false, error: "The worker could not complete this batch." }, 500);
  }
});
