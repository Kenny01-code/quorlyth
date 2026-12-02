import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const APP_ORIGIN = "https://quorlyth.vercel.app";

function corsHeaders(origin: string | null) {
  const allowed = origin === APP_ORIGIN
    || origin === "https://quorlyth-ighiledivine77-5079s-projects.vercel.app"
    || /^https:\/\/quorlyth-[a-z0-9-]+-ighiledivine77-5079s-projects\.vercel\.app$/i.test(origin || "");
  return {
    "Access-Control-Allow-Origin": allowed && origin ? origin : APP_ORIGIN,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function reply(status: number, body: Record<string, unknown>, origin: string | null = null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

function asArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

Deno.serve(async (request: Request) => {
  const send = (status: number, body: Record<string, unknown>) =>
    send(status, body, request.headers.get("origin"));
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(request.headers.get("origin")) });
  if (request.method !== "POST") return send(405, { error: "Use POST to delete an account." });

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return send(401, { error: "Sign in again before deleting your account." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return send(500, { error: "Account deletion is not configured on this project." });
  }

  const caller = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await caller.auth.getUser();
  const user = authData.user;
  if (authError || !user) return send(401, { error: "Your sign-in session is not valid. Sign in again and retry." });

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const userId = user.id;

  try {
    const records: Array<{ path: string; data: Record<string, unknown> }> = [];
    for (let start = 0; ; start += 1000) {
      const { data, error } = await admin.from("docs").select("path,data").range(start, start + 999);
      if (error) throw new Error("Could not inspect your Quorlyth data before deletion: " + error.message);
      const page = (data || []) as Array<{ path: string; data: Record<string, unknown> }>;
      records.push(...page);
      if (page.length < 1000) break;
      if (records.length > 20000) throw new Error("This account has too much workspace history to safely delete in one request. Contact support for a reviewed deletion.");
    }

    const rootOwner = records.find(record => record.path === "config/owner")?.data?.id === userId;
    const ownedCommunities = records.filter(record =>
      record.path.startsWith("communities/")
      && (record.data?.ownerId === userId || record.data?.createdBy === userId)
    );
    const ownedStandaloneProjects = records.filter(record =>
      record.path.startsWith("standaloneProjects/") && record.data?.createdBy === userId
    );
    if (rootOwner || ownedCommunities.length || ownedStandaloneProjects.length) {
      return send(409, {
        error: "Transfer platform, community, or project ownership before deleting this account. This prevents shared spaces from being left without an owner.",
        ownershipTransferRequired: true,
        ownedCommunities: ownedCommunities.length,
        ownedProjects: ownedStandaloneProjects.length,
        platformOwner: rootOwner,
      });
    }

    const { data: ownedRows, error: inventoryError } = await admin.rpc("list_account_storage_objects", {
      p_user_id: userId,
    });
    if (inventoryError) {
      throw new Error("Could not safely inventory your private uploads for deletion: " + inventoryError.message);
    }
    const ownedObjects = (ownedRows || []) as Array<{ bucket_id: string; name: string }>;

    const deletedPaths = new Set<string>();
    for (const item of ownedObjects) deletedPaths.add(item.name);
    const buckets = [...new Set(ownedObjects.map(item => item.bucket_id))];
    for (const bucket of buckets) {
      const names = ownedObjects.filter(item => item.bucket_id === bucket).map(item => item.name);
      for (let start = 0; start < names.length; start += 100) {
        const { error } = await admin.storage.from(bucket).remove(names.slice(start, start + 100));
        if (error) throw new Error("Could not delete a private upload from " + bucket + ": " + error.message);
      }
    }

    const deletePaths: string[] = [];
    const updates: Array<{ path: string; data: Record<string, unknown> }> = [];
    const personalPrefixes = [
      "profiles/" + userId,
      "members/" + userId,
      "votes/" + userId,
      "requests/" + userId,
      "data/users/" + userId,
    ];

    for (const record of records) {
      const path = record.path;
      const data = record.data || {};
      if (personalPrefixes.some(prefix => path === prefix || path.startsWith(prefix + "/"))) {
        deletePaths.push(path);
        continue;
      }

      if (path.startsWith("standaloneProjectMembers/") && data.userId === userId) {
        const next = {
          ...data,
          status: "removed",
          role: "contributor",
          managerApplication: { status: "declined", revokedAt: Date.now() },
          removedAt: Date.now(),
        };
        updates.push({ path, data: next });
        continue;
      }

      if (path.startsWith("standaloneTasks/") || path.startsWith("milestones/")) {
        const accepted = asArray(data.assigneeIds).filter(id => id !== userId);
        const pending = asArray(data.pendingAssigneeIds).filter(id => id !== userId);
        const declined = asArray(data.declinedAssigneeIds).filter(id => id !== userId);
        if (accepted.length !== asArray(data.assigneeIds).length
          || pending.length !== asArray(data.pendingAssigneeIds).length
          || declined.length !== asArray(data.declinedAssigneeIds).length
          || data.assigneeId === userId) {
          updates.push({
            path,
            data: {
              ...data,
              assigneeIds: accepted,
              assigneeId: accepted[0] || null,
              pendingAssigneeIds: pending,
              declinedAssigneeIds: declined,
              updatedAt: Date.now(),
            },
          });
        }
        continue;
      }

      if (path.startsWith("communities/")) {
        const moderators = asArray(data.moderatorIds).filter(id => id !== userId);
        const managers = asArray(data.managerIds).filter(id => id !== userId);
        const badges = data.memberBadges && typeof data.memberBadges === "object"
          ? { ...(data.memberBadges as Record<string, unknown>) }
          : null;
        if (badges && userId in badges) delete badges[userId];
        if (moderators.length !== asArray(data.moderatorIds).length
          || managers.length !== asArray(data.managerIds).length
          || (badges && data.memberBadges && Object.keys(badges).length !== Object.keys(data.memberBadges as object).length)) {
          updates.push({ path, data: { ...data, moderatorIds: moderators, managerIds: managers, ...(badges ? { memberBadges: badges } : {}) } });
        }
        continue;
      }

      if (data.userId === userId && /^(chatReads|chatPreferences|chatMessageHides|chatMessageReactions|chatMessageEdits)\//.test(path)) {
        deletePaths.push(path);
      }

      if (deletedPaths.size && data.attachments && Array.isArray(data.attachments)) {
        const attachments = (data.attachments as Array<Record<string, unknown>>).filter(item => !deletedPaths.has(String(item.path || "")));
        if (attachments.length !== (data.attachments as unknown[]).length) {
          updates.push({ path, data: { ...data, attachments } });
        }
      }
    }

    for (const update of updates) {
      const { error } = await admin.from("docs").update({ data: update.data }).eq("path", update.path);
      if (error) throw new Error("Could not clean a shared record before account deletion: " + error.message);
    }
    if (deletePaths.length) {
      const uniquePaths = [...new Set(deletePaths)];
      for (let start = 0; start < uniquePaths.length; start += 100) {
        const { error } = await admin.from("docs").delete().in("path", uniquePaths.slice(start, start + 100));
        if (error) throw new Error("Could not delete private account records: " + error.message);
      }
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) throw new Error("Could not delete the authentication account: " + deleteError.message);

    return send(200, {
      ok: true,
      deleted: true,
      privateFilesRemoved: ownedObjects.length,
      personalRecordsRemoved: deletePaths.length,
      sharedHistoryPreserved: true,
    });
  } catch (error) {
    return send(500, { error: error instanceof Error ? error.message : "Account deletion failed. Please contact support." });
  }
});
