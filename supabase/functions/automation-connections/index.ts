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
async function sendApiRequest(admin: ReturnType<typeof createClient>, userId: string, input: Json) {
  const connection = await loadConnection(admin, userId, clean(input.connectionId, 80));
  const method = clean(input.method || "GET", 10).toUpperCase();
  if (!["GET","POST","PUT","PATCH","DELETE"].includes(method)) throw new Error("Choose GET, POST, PUT, PATCH or DELETE.");
  const endpoint = clean(input.path || "/", 1500);
  const url = resolveRequestUrl(connection.base_url, endpoint);
  const headerName = safeHeaderName(connection.auth_header_name || "Authorization");
  const secret = String(connection.decrypted_secret || "");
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
      try {
        const apiResult = JSON.parse(responseText);
        if (apiResult && typeof apiResult === "object" && (apiResult.ok === false || apiResult.success === false)) {
          throw new Error(String(apiResult.error || apiResult.message || "The connected service rejected this request."));
        }
      } catch (failure) {
        if (failure instanceof Error && failure.message !== "Unexpected end of JSON input") throw failure;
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
      const { data, error } = await admin.rpc("list_automation_api_connections", { p_user_id: user.id });
      if (error) throw new Error("Could not load your saved API connections.");
      return reply(req, 200, { ok: true, connections: data || [] });
    }
    if (action === "create") {
      const name = clean(body.name, 80);
      const baseUrl = assertPublicHttpsUrl(clean(body.baseUrl, 500)).toString().replace(/\/$/, "");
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
      return reply(req, 200, { ok: true, disconnected: data === true });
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
