import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.45.0";

type Json = Record<string, unknown>;
const PROJECT_URL = Deno.env.get("SUPABASE_URL") || "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")
  || (() => { try { return JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}").default || ""; } catch { return ""; } })();
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  || (() => { try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}").default || ""; } catch { return ""; } })();

function cors(origin: string | null) {
  const allowed = origin === "https://quorlyth.vercel.app"
    || /^https:\/\/quorlyth-[a-z0-9-]+-ighiledivine77-5079s-projects\.vercel\.app$/i.test(origin || "");
  return {
    "Access-Control-Allow-Origin": allowed && origin ? origin : "https://quorlyth.vercel.app",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
function reply(req: Request, status: number, body: Json) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req.headers.get("origin")), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
const clean = (value: unknown, max = 500) => typeof value === "string" ? value.trim().slice(0, max) : "";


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

function assertPublicHttpsUrl(raw: string) {
  let target: URL;
  try { target = new URL(raw); } catch { throw new Error("Enter a valid API address."); }
  const host = target.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(host);
  const ipv6 = host.includes(":");
  if (target.protocol !== "https:" || target.username || target.password
    || !host.includes(".") || ipv4 || ipv6
    || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")
    || host.endsWith(".internal") || host.endsWith(".test") || host === "metadata.google.internal"
    || target.search || target.hash) {
    throw new Error("Use a public HTTPS API address. Local, private, IP-address and credential-bearing addresses are not allowed.");
  }
  return target;
}
function safeHeaderName(raw: string) {
  const name = raw.trim();
  if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,80}$/.test(name)
    || ["host","content-length","cookie","set-cookie","connection","transfer-encoding","proxy-authorization","upgrade"].includes(name.toLowerCase())) {
    throw new Error("Choose a valid authentication header name.");
  }
  return name;
}
function resolveRequestUrl(baseUrl: string, endpoint: string) {
  const base = assertPublicHttpsUrl(baseUrl);
  const raw = endpoint.trim() || "/";
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) {
    throw new Error("Use a path on the connected API, not a different website.");
  }
  const target = new URL(raw.startsWith("/") ? raw : "/" + raw, base);
  if (target.origin !== base.origin || target.protocol !== "https:") {
    throw new Error("This request must stay on the API address saved in this connection.");
  }
  return target;
}
async function readLimitedText(response: Response, limit = 64 * 1024) {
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
async function loadConnection(admin: ReturnType<typeof createClient>, userId: string, connectionId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(connectionId)) throw new Error("Choose a valid saved API connection.");
  const { data, error } = await admin.rpc("get_automation_api_connection", {
    p_user_id: userId,
    p_connection_id: connectionId,
  });
  if (error) throw new Error("Could not load this encrypted API connection.");
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.decrypted_secret || !row?.base_url) throw new Error("This API connection is no longer available. Reconnect it in Automations.");
  return row as {
    id: string; name: string; base_url: string; auth_header_name: string; auth_prefix: string; decrypted_secret: string;
  };
}
async function refreshOAuthAccessToken(admin: ReturnType<typeof createClient>, userId: string, connectionId: string, currentToken: string) {
  const { data, error } = await admin.rpc("get_social_automation_refresh_details", {
    p_user_id: userId,
    p_connection_id: connectionId,
  });
  if (error) throw new Error("Could not check this connected account's token expiry.");
  const detail = Array.isArray(data) ? data[0] : data;
  if (!detail) return currentToken;
  const expiresAt = detail.token_expires_at ? new Date(detail.token_expires_at).getTime() : 0;
  if (!expiresAt || expiresAt > Date.now() + 120000) return currentToken;
  const refreshToken = String(detail.refresh_token || "");
  if (!refreshToken) throw new Error("This " + String(detail.provider) + " account has expired. Reconnect it before using it in a workflow.");
  const clientId = String(detail.client_id || "");
  const clientSecret = String(detail.client_secret || "");
  if (!clientId || !clientSecret) throw new Error("The " + String(detail.provider) + " app is no longer configured. Ask the platform owner to check Settings.");

  const endpoint = detail.provider === "google" ? "https://oauth2.googleapis.com/token"
    : detail.provider === "slack" ? "https://slack.com/api/oauth.v2.access"
      : detail.provider === "github" ? "https://github.com/login/oauth/access_token"
        : "";
  if (!endpoint) throw new Error("This provider does not have an automated token refresh flow.");
  const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret });
  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...(detail.provider === "github" ? { Accept: "application/json" } : {}) },
    body,
  });
  const refreshed = await response.json().catch(() => ({})) as Json;
  if (!response.ok || !refreshed.access_token || refreshed.ok === false) {
    throw new Error("The " + String(detail.provider) + " account could not be refreshed. Reconnect it in Automations.");
  }
  const expiresAtNext = refreshed.expires_in ? new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString() : null;
  const refreshExpiresAt = refreshed.refresh_token_expires_in
    ? new Date(Date.now() + Number(refreshed.refresh_token_expires_in) * 1000).toISOString()
    : detail.refresh_token_expires_at || null;
  const { error: saveError } = await admin.rpc("save_social_automation_refreshed_tokens", {
    p_user_id: userId,
    p_connection_id: connectionId,
    p_access_token: refreshed.access_token,
    p_refresh_token: refreshed.refresh_token || refreshToken,
    p_token_expires_at: expiresAtNext,
    p_refresh_token_expires_at: refreshExpiresAt,
  });
  if (saveError) throw new Error("The refreshed provider token could not be saved securely.");
  return String(refreshed.access_token);
}

async function sendNativeMessage(
  admin: ReturnType<typeof createClient>,
  userId: string,
  connection: Awaited<ReturnType<typeof loadConnection>>,
  input: Json,
) {
  const { data, error } = await admin.rpc("get_social_automation_refresh_details", {
    p_user_id: userId,
    p_connection_id: connection.id,
  });
  if (error) throw new Error("Could not verify this connected account.");
  const detail = Array.isArray(data) ? data[0] : data;
  if (!detail) throw new Error("Choose a connected Google or Slack account for this action.");
  const accessToken = await refreshOAuthAccessToken(admin,userId,connection.id,String(connection.decrypted_secret));
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(),15000);
  try {
    if (input.nativeAction === "slack_message") {
      if (detail.provider !== "slack") throw new Error("Choose a Slack workspace account.");
      const channelName = clean(input.nativeChannel,100).replace(/^#/,"").toLowerCase();
      const message = clean(input.message,4000);
      if (!channelName || !message) throw new Error("Choose a channel and write the message first.");
      let cursor = "";
      let channelId = "";
      for(let page=0;page<4 && !channelId;page++){
        const endpoint = new URL("https://slack.com/api/conversations.list");
        endpoint.searchParams.set("limit","200");
        endpoint.searchParams.set("types","public_channel,private_channel");
        if(cursor)endpoint.searchParams.set("cursor",cursor);
        const response = await fetch(endpoint.toString(),{
          headers:{Authorization:"Bearer "+accessToken,Accept:"application/json"},
          signal:controller.signal,
          redirect:"error",
        });
        const payload = await response.json().catch(()=>({}));
        if(!response.ok || payload.ok!==true)throw new Error(String(payload.error||"Slack could not list the channels available to this app."));
        const found=(Array.isArray(payload.channels)?payload.channels:[]).find((channel:Record<string,unknown>)=>String(channel.name||"").toLowerCase()===channelName||String(channel.id||"").toLowerCase()===channelName);
        if(found)channelId=String(found.id);
        cursor=String(payload.response_metadata?.next_cursor||"");
        if(!cursor)break;
      }
      if(!channelId)throw new Error("Slack could not find #"+channelName+". Invite the Quorlyth app to that channel and try again.");
      const response=await fetch("https://slack.com/api/chat.postMessage",{
        method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},
        signal:controller.signal,redirect:"error",
        body:JSON.stringify({channel:channelId,text:message}),
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||payload.ok!==true)throw new Error("Slack could not send the message: "+String(payload.error||response.statusText));
      return {ok:true,status:response.status,statusText:"Message sent",contentType:"application/json",output:{channel:channelName},connectionName:connection.name};
    }
    if(input.nativeAction==="gmail_email"){
      if(detail.provider!=="google")throw new Error("Choose a Google Workspace account for this email.");
      const recipients=clean(input.emailTo,1000).split(/[;,\n]+/).map(value=>value.trim()).filter(Boolean);
      if(!recipients.length||recipients.length>20||recipients.some(value=>! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)))throw new Error("Add between 1 and 20 valid email addresses.");
      const subject=clean(input.emailSubject,250).replace(/[\r\n]/g," ");
      const message=clean(input.emailBody,20000);
      if(!subject||!message)throw new Error("Add an email subject and message.");
      const mime=["To: undisclosed-recipients:;","Bcc: "+recipients.join(", "),"Subject: "+subject,"MIME-Version: 1.0","Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: 8bit","",message].join("\r\n");
      const bytes=new TextEncoder().encode(mime);
      let binary="";
      for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
      const raw=btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
      const response=await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send",{
        method:"POST",headers:{Authorization:"Bearer "+accessToken,"Content-Type":"application/json"},
        signal:controller.signal,redirect:"error",body:JSON.stringify({raw}),
      });
      const payload=await response.json().catch(()=>({}));
      if(!response.ok||!payload.id)throw new Error("Gmail could not send the email: "+String(payload.error?.message||response.statusText));
      return {ok:true,status:response.status,statusText:"Email sent",contentType:"application/json",output:{messageId:payload.id,recipientCount:recipients.length},connectionName:connection.name};
    }
    throw new Error("Choose a supported native message action.");
  }finally{
    clearTimeout(timeout);
  }
}

async function sendNativeLinearAction(
  admin: ReturnType<typeof createClient>,
  userId: string,
  connection: Awaited<ReturnType<typeof loadConnection>>,
  input: Json,
) {
  if (new URL(connection.base_url).hostname.toLowerCase() !== "api.linear.app") {
    throw new Error("Choose the saved Linear connection for this action.");
  }
  if (String(connection.auth_header_name || "").toLowerCase() !== "authorization" || String(connection.auth_prefix || "") !== "") {
    throw new Error("Linear personal API keys must use the Authorization header with no token prefix. Reconnect Linear with its preset.");
  }
  const token = String(connection.decrypted_secret || "");
  if (!token || /[\\r\\n]/.test(token)) throw new Error("The saved Linear API key is not valid.");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const linearQuery = async (query: string, variables: Json = {}) => {
      const response = await fetch("https://api.linear.app/graphql", {
        method: "POST",
        headers: { Authorization: token, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ query, variables }),
        redirect: "error",
        signal: controller.signal,
      });
      const responseText = await readLimitedText(response);
      let payload: Json;
      try { payload = JSON.parse(responseText || "{}") as Json; }
      catch { throw new Error("Linear returned an unreadable response."); }
      if (!response.ok) throw new Error("Linear returned HTTP " + response.status + " " + response.statusText + ".");
      const errors = Array.isArray(payload.errors) ? payload.errors as Json[] : [];
      if (errors.length) throw new Error("Linear: " + clean(errors[0].message, 240));
      if (!payload.data || typeof payload.data !== "object") throw new Error("Linear did not return a usable GraphQL result.");
      return payload.data as Json;
    };

    let output: Json;
    let statusText: string;
    if (input.nativeAction === "linear_create_issue") {
      const title = clean(input.linearIssueTitle, 250);
      const description = clean(input.linearIssueDescription, 12000);
      const requestedTeam = clean(input.linearTeamName, 80) || "Quorlyth";
      if (!title) throw new Error("Add an issue title before creating a Linear issue.");
      const teamData = await linearQuery("query QuorlythTeams { teams { nodes { id name key } } }");
      const teamsRoot = teamData.teams && typeof teamData.teams === "object" ? teamData.teams as Json : {};
      const teams = Array.isArray(teamsRoot.nodes) ? teamsRoot.nodes as Json[] : [];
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
      const result = created.issueCreate && typeof created.issueCreate === "object" ? created.issueCreate as Json : {};
      const issue = result.issue && typeof result.issue === "object" ? result.issue as Json : {};
      if (result.success !== true || !issue.identifier) throw new Error("Linear did not confirm that the issue was created.");
      output = { issue: { identifier: issue.identifier, title: issue.title, url: issue.url } };
      statusText = "Created " + String(issue.identifier);
    } else if (input.nativeAction === "linear_update_issue") {
      const issueId = clean(input.linearIssueId, 100);
      const title = clean(input.linearIssueTitle, 250);
      const description = clean(input.linearIssueDescription, 12000);
      if (!issueId) throw new Error("Enter a Linear issue ID or identifier, such as QUO-12.");
      const update: Json = {};
      if (title) update.title = title;
      if (description) update.description = description;
      if (!Object.keys(update).length) throw new Error("Add a new title or description before updating this issue.");
      const updated = await linearQuery(
        "mutation QuorlythUpdateIssue($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { id identifier title url } } }",
        { id: issueId, input: update },
      );
      const result = updated.issueUpdate && typeof updated.issueUpdate === "object" ? updated.issueUpdate as Json : {};
      const issue = result.issue && typeof result.issue === "object" ? result.issue as Json : {};
      if (result.success !== true || !issue.identifier) throw new Error("Linear did not confirm that the issue was updated.");
      output = { issue: { identifier: issue.identifier, title: issue.title, url: issue.url } };
      statusText = "Updated " + String(issue.identifier);
    } else {
      throw new Error("Choose a supported Linear issue action.");
    }

    const { error: touchError } = await admin.rpc("touch_automation_api_connection", {
      p_user_id: userId,
      p_connection_id: connection.id,
    });
    if (touchError) console.warn("Linear connection usage timestamp could not be updated.");
    return { ok: true, status: 200, statusText, contentType: "application/json", output, connectionName: connection.name };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendApiRequest(admin: ReturnType<typeof createClient>, userId: string, input: Json) {
  const connection = await loadConnection(admin, userId, clean(input.connectionId, 80));
  await assertPublicDnsResolution(new URL(connection.base_url).hostname);
  if(input.nativeAction==="slack_message"||input.nativeAction==="gmail_email")return await sendNativeMessage(admin,userId,connection,input);
  if(input.nativeAction==="linear_create_issue"||input.nativeAction==="linear_update_issue")return await sendNativeLinearAction(admin,userId,connection,input);
  const method = clean(input.method || "GET", 10).toUpperCase();
  if (!["GET","POST","PUT","PATCH","DELETE"].includes(method)) throw new Error("Choose GET, POST, PUT, PATCH or DELETE.");
  const endpoint = clean(input.path || "/", 1500);
  const url = resolveRequestUrl(connection.base_url, endpoint);
  const headerName = safeHeaderName(connection.auth_header_name || "Authorization");
  const secret = await refreshOAuthAccessToken(admin,userId,connection.id,String(connection.decrypted_secret || ""));
  const prefix = String(connection.auth_prefix || "");
  if (/[\r\n]/.test(secret) || /[\r\n]/.test(prefix)) throw new Error("The saved API credential contains invalid header characters.");

  const headers = new Headers({
    "Accept": "application/json, text/plain, */*",
    [headerName]: prefix + secret,
  });
  let body: string | undefined;
  if (method !== "GET" && method !== "DELETE" && input.body !== undefined && input.body !== null && input.body !== "") {
    const payload = typeof input.body === "string" ? input.body : JSON.stringify(input.body);
    if (new TextEncoder().encode(payload).byteLength > 64 * 1024) throw new Error("Request body must be 64 KB or smaller.");
    body = payload;
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url.toString(), {
      method,
      headers,
      body,
      redirect: "error",
      signal: controller.signal,
    });
    const responseText = await readLimitedText(response);
    const contentType = response.headers.get("content-type") || "";
    if (response.ok && contentType.includes("json") && responseText) {
      let apiResult: Record<string, unknown> | null = null;
      try { apiResult = JSON.parse(responseText) as Record<string, unknown>; } catch { /* Some APIs label plain-text errors as JSON. */ }
      if (apiResult && (apiResult.ok === false || apiResult.success === false)) {
        throw new Error(String(apiResult.error || apiResult.message || "The connected service rejected this request."));
      }
    }
    let output: unknown = responseText;
    if (contentType.includes("json")) {
      try { output = responseText ? JSON.parse(responseText) : null; } catch { output = responseText; }
    } else if (!responseText) output = null;
    const { error: touchError } = await admin.rpc("touch_automation_api_connection", {
      p_user_id: userId,
      p_connection_id: connection.id,
    });
    if (touchError) console.warn("API connection usage timestamp could not be updated.");
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      contentType,
      output,
      truncated: responseText.length >= 64 * 1024,
      connectionName: connection.name,
    };
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req.headers.get("origin")) });
  if (req.method !== "POST") return reply(req, 405, { error: "Use POST for automation connection actions." });
  if (!PROJECT_URL || !ANON_KEY || !SERVICE_KEY) return reply(req, 500, { error: "Automation connections are not configured on this server." });

  const authorization = req.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return reply(req, 401, { error: "Sign in to manage automation connections." });
  const userClient = createClient(PROJECT_URL, ANON_KEY, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(PROJECT_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  const user = authData.user;
  if (authError || !user) return reply(req, 401, { error: "Your Quorlyth session expired. Sign in again." });

  let body: Json;
  try { body = await req.json(); } catch { return reply(req, 400, { error: "Send a valid JSON request." }); }
  const action = clean(body.action, 30);

  try {
    if (action === "list") {
      const [apiResult, oauthResult] = await Promise.all([
        admin.rpc("list_automation_api_connections", { p_user_id: user.id }),
        admin.rpc("list_social_connections", { p_user_id: user.id }),
      ]);
      if (apiResult.error) throw new Error("Could not load your saved API connections.");
      if (oauthResult.error) throw new Error("Could not load your authorised app connections.");
      const apiConnections = (apiResult.data || []).map((row: Json) => ({ ...row, source: "api" }));
      const oauthHosts: Record<string, string> = {
        google: "https://www.googleapis.com",
        slack: "https://slack.com",
        github: "https://api.github.com",
      };
      const oauthLabels: Record<string, string> = { google: "Google Workspace", slack: "Slack", github: "GitHub" };
      const oauthConnections = (oauthResult.data || [])
        .filter((row: Json) => Object.prototype.hasOwnProperty.call(oauthHosts, String(row.provider)))
        .map((row: Json) => ({
          id: row.connection_id,
          name: oauthLabels[row.provider] + " · " + String(row.account_name || row.username || "Connected account"),
          base_url: oauthHosts[row.provider],
          auth_header_name: "Authorization",
          auth_prefix: "Bearer ",
          status: "connected",
          created_at: row.connected_at,
          last_used_at: null,
          source: "oauth",
          provider: row.provider,
        }));
      return reply(req, 200, { ok: true, connections: [...apiConnections,...oauthConnections] });
    }
    if (action === "create") {
      const name = clean(body.name, 80);
      const parsedBaseUrl = assertPublicHttpsUrl(clean(body.baseUrl, 500));
      await assertPublicDnsResolution(parsedBaseUrl.hostname);
      const baseUrl = parsedBaseUrl.toString().replace(/\/$/, "");
      const authHeaderName = safeHeaderName(clean(body.authHeaderName || "Authorization", 80));
      const authPrefix = clean(body.authPrefix ?? "Bearer ", 80);
      const secret = typeof body.secret === "string" ? body.secret.trim() : "";
      if (secret.length < 4 || secret.length > 10000) throw new Error("Enter a valid API token or key.");
      const { data, error } = await admin.rpc("create_automation_api_connection", {
        p_user_id: user.id,
        p_name: name,
        p_base_url: baseUrl,
        p_auth_header_name: authHeaderName,
        p_auth_prefix: authPrefix,
        p_secret: secret,
      });
      if (error) throw new Error(error.message || "Could not save this API connection securely.");
      return reply(req, 200, { ok: true, connection: data });
    }
    if (action === "delete") {
      const connectionId = clean(body.connectionId, 80);
      if (!/^[0-9a-f-]{36}$/i.test(connectionId)) throw new Error("Choose a valid saved API connection.");
      const { data, error } = await admin.rpc("delete_automation_api_connection", { p_user_id: user.id, p_connection_id: connectionId });
      if (error) throw new Error("Could not disconnect this API account securely.");
      if (data === true) return reply(req, 200, { ok: true, disconnected: true, source: "api" });
      const { data: socialData, error: socialError } = await admin.rpc("delete_social_connection", {
        p_user_id: user.id,
        p_connection_id: connectionId,
      });
      if (socialError) throw new Error("Could not disconnect this authorised account securely.");
      return reply(req, 200, { ok: true, disconnected: socialData === true, source: "oauth" });
    }
    if (action === "request") {
      const result = await sendApiRequest(admin, user.id, body);
      return reply(req, 200, { ok: true, result });
    }
    if (action === "team-message") {
      const projectId = clean(body.projectId, 180);
      const message = clean(body.message, 320);
      const recipientIds = Array.isArray(body.recipientIds)
        ? body.recipientIds.filter((value): value is string => typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value)).slice(0, 250)
        : null;
      const { data, error } = await admin.rpc("send_automation_project_message", {
        p_owner_id: user.id,
        p_project_id: projectId,
        p_workflow_id: clean(body.workflowId, 180) || "manual",
        p_event_id: clean(body.eventId, 180) || crypto.randomUUID(),
        p_message: message,
        p_recipient_ids: recipientIds,
      });
      if (error) throw new Error(error.message || "Could not send the project message.");
      return reply(req, 200, { ok: true, result: data });
    }
    return reply(req, 400, { error: "Unknown automation connection action." });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 450) : "Automation connection request failed.";
    console.error("Automation connection action failed:", action, message);
    return reply(req, 400, { error: message });
  }
});
