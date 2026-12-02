CREATE OR REPLACE FUNCTION private.enqueue_automation_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  trigger_name text;
  event_payload jsonb;
  event_at bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  enabled_now boolean := false;
begin
  select settings.enabled into enabled_now
  from private.automation_worker_settings settings
  where settings.singleton = true;
  if not coalesce(enabled_now, false) then return new; end if;

  trigger_name := null;
  event_payload := jsonb_build_object(
    'id', split_part(new.path, '/', 2),
    'at', event_at
  );

  if new.path ~ '^ideas/[^/]+$' and tg_op = 'INSERT' then
    trigger_name := 'idea.created';
    event_payload := event_payload || jsonb_build_object(
      'title', coalesce(new.data->>'title',''),
      'body', coalesce(new.data->>'body',''),
      'communityId', coalesce(new.data->>'cid',''),
      'actorId', coalesce(new.data->>'authorId',''),
      'entityType', 'idea'
    );
  elsif new.path ~ '^standaloneProjects/[^/]+$' and tg_op = 'INSERT' then
    trigger_name := 'workspace.created';
    event_payload := event_payload || jsonb_build_object(
      'projectId', split_part(new.path, '/', 2),
      'title', coalesce(new.data->>'title',''),
      'summary', coalesce(new.data->>'summary',''),
      'actorId', coalesce(new.data->>'createdBy',''),
      'workspaceId', split_part(new.path, '/', 2),
      'entityType', 'workspace'
    );
  elsif new.path ~ '^standaloneProjects/[^/]+$' and tg_op = 'UPDATE'
    and (
      old.data->>'title' is distinct from new.data->>'title'
      or old.data->>'summary' is distinct from new.data->>'summary'
      or old.data->>'dueAt' is distinct from new.data->>'dueAt'
      or old.data->>'status' is distinct from new.data->>'status'
    ) then
    trigger_name := 'workspace.updated';
    event_payload := event_payload || jsonb_build_object(
      'projectId', split_part(new.path, '/', 2),
      'workspaceId', split_part(new.path, '/', 2),
      'title', coalesce(new.data->>'title',''),
      'summary', coalesce(new.data->>'summary',''),
      'status', coalesce(new.data->>'status','active'),
      'dueAt', new.data->'dueAt',
      'actorId', coalesce(new.data->>'updatedBy',new.data->>'createdBy',''),
      'entityType', 'workspace'
    );
  elsif new.path ~ '^standaloneTasks/[^/]+$' and tg_op = 'UPDATE' then
    if old.data->>'status' = 'todo' and new.data->>'status' = 'in_progress' then
      trigger_name := 'task.started';
    elsif coalesce(old.data->>'status','') <> 'done' and new.data->>'status' = 'done' then
      trigger_name := 'task.completed';
    elsif (
      old.data->>'title' is distinct from new.data->>'title'
      or old.data->>'description' is distinct from new.data->>'description'
      or old.data->>'acceptanceCriteria' is distinct from new.data->>'acceptanceCriteria'
      or old.data->>'dueAt' is distinct from new.data->>'dueAt'
      or old.data->>'assigneeId' is distinct from new.data->>'assigneeId'
      or old.data->'assigneeIds' is distinct from new.data->'assigneeIds'
      or old.data->>'status' is distinct from new.data->>'status'
    ) then
      trigger_name := 'task.updated';
    end if;
    if trigger_name is not null then
      event_payload := event_payload || jsonb_build_object(
        'taskId', split_part(new.path, '/', 2),
        'projectId', coalesce(new.data->>'projectId',''),
        'workspaceId', coalesce(new.data->>'projectId',''),
        'title', coalesce(new.data->>'title',''),
        'summary', coalesce(new.data->>'description',''),
        'status', coalesce(new.data->>'status','todo'),
        'dueAt', new.data->'dueAt',
        'assigneeId', coalesce(new.data->>'assigneeId',''),
        'assigneeIds', coalesce(new.data->'assigneeIds','[]'::jsonb),
        'actorId', coalesce(new.data->>'updatedBy',new.data->>'createdBy',new.data->>'assigneeId',''),
        'entityType', 'task'
      );
    end if;
  elsif new.path ~ '^milestones/[^/]+$' and tg_op = 'UPDATE'
    and old.data->>'status' = 'todo' and new.data->>'status' = 'in_progress' then
    trigger_name := 'milestone.started';
    event_payload := event_payload || jsonb_build_object(
      'projectId', coalesce(new.data->>'projectId',''),
      'title', coalesce(new.data->>'title',''),
      'summary', coalesce(new.data->>'acceptanceCriteria',new.data->>'description',''),
      'actorId', coalesce(new.data->>'updatedBy',new.data->>'assigneeId',''),
      'entityType', 'milestone'
    );
  elsif new.path ~ '^standaloneArtifacts/[^/]+$' then
    if tg_op = 'INSERT' and coalesce(new.data->>'status','submitted') = 'submitted' then
      trigger_name := 'evidence.submitted';
    elsif tg_op = 'UPDATE' and old.data->>'status' = 'submitted'
      and new.data->>'status' in ('approved','changes_requested') then
      trigger_name := 'evidence.reviewed';
    end if;
    if trigger_name is not null then
      event_payload := event_payload || jsonb_build_object(
        'projectId', coalesce(new.data->>'projectId',''),
        'workspaceId', coalesce(new.data->>'projectId',''),
        'taskId', coalesce(new.data->>'taskId',''),
        'title', coalesce(new.data->>'summary','Evidence submitted'),
        'summary', coalesce(new.data->>'summary',''),
        'status', coalesce(new.data->>'status','submitted'),
        'actorId', coalesce(new.data->>'reviewedBy',new.data->>'submittedBy',''),
        'entityType', 'evidence'
      );
    end if;
  elsif new.path ~ '^workSubmissions/[^/]+$' then
    if tg_op = 'INSERT' and coalesce(new.data->>'status','submitted') = 'submitted' then
      trigger_name := 'evidence.submitted';
    elsif tg_op = 'UPDATE' and old.data->>'status' = 'submitted'
      and new.data->>'status' in ('approved','changes_requested') then
      trigger_name := 'evidence.reviewed';
    end if;
    if trigger_name is not null then
      event_payload := event_payload || jsonb_build_object(
        'projectId', coalesce(new.data->>'projectId',''),
        'milestoneId', coalesce(new.data->>'milestoneId',''),
        'title', coalesce(new.data->>'summary','Milestone evidence submitted'),
        'summary', coalesce(new.data->>'summary',''),
        'status', coalesce(new.data->>'status','submitted'),
        'actorId', coalesce(new.data->>'reviewedBy',new.data->>'submittedBy',''),
        'entityType', 'evidence'
      );
    end if;
  end if;

  if trigger_name is null then return new; end if;

  insert into private.automation_event_queue (trigger_type, source_path, payload)
  values (trigger_name, new.path, event_payload);

  -- Immediate wake-up; the scheduled poll below is the durable recovery path.
  begin
    perform net.http_post(
      url := 'https://tujvptxjmkihwrqbqmyk.supabase.co/functions/v1/automation-worker',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'apikey', (select secret.decrypted_secret from vault.decrypted_secrets secret where secret.name = 'automation_worker_publishable_key'),
        'Authorization', 'Bearer ' || (select secret.decrypted_secret from vault.decrypted_secrets secret where secret.name = 'automation_worker_token')
      ),
      body := jsonb_build_object('source', 'docs-trigger'),
      timeout_milliseconds := 5000
    );
  exception when others then
    -- The 30-second Cron worker will recover queued events.
    null;
  end;

  return new;
end;
$function$


-- Keep the automation trigger catalogue aligned with real database events.
-- The DB event dispatcher already emits these exact event keys:
-- task.updated and workspace.updated. The frontend/AI catalogue now exposes them.

create or replace function private.automation_jwt_role()
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', ''),
    ''
  );
$$;

revoke all on function private.automation_jwt_role() from public, anon, authenticated;
grant execute on function private.automation_jwt_role() to postgres, service_role;

-- These SECURITY DEFINER RPCs already grant EXECUTE only to service_role.
-- Read both PostgREST claim formats so the additional in-function check works
-- with legacy JWT keys and the newer Supabase API-key gateway claim format.
do $migration$
declare
  target record;
  original_definition text;
  updated_definition text;
begin
  for target in
    select p.oid, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'create_automation_api_connection',
        'delete_automation_api_connection',
        'get_automation_api_connection',
        'list_automation_api_connections',
        'get_social_automation_refresh_details',
        'save_social_automation_refreshed_tokens'
      )
  loop
    original_definition := pg_get_functiondef(target.oid);
    updated_definition := replace(
      original_definition,
      'coalesce(current_setting(''request.jwt.claim.role'', true),'''')',
      'private.automation_jwt_role()'
    );
    if updated_definition = original_definition then
      raise exception 'Expected service-role claim guard was not found in %. Update the migration before applying.', target.proname;
    end if;
    execute updated_definition;
  end loop;
end;
$migration$;

-- Keep the privileged RPC grants explicit. No browser role receives execution.
revoke all on function public.create_automation_api_connection(uuid,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.delete_automation_api_connection(uuid,uuid) from public, anon, authenticated;
revoke all on function public.get_automation_api_connection(uuid,uuid) from public, anon, authenticated;
revoke all on function public.list_automation_api_connections(uuid) from public, anon, authenticated;
revoke all on function public.get_social_automation_refresh_details(uuid,uuid) from public, anon, authenticated;
revoke all on function public.save_social_automation_refreshed_tokens(uuid,uuid,text,text,timestamptz,timestamptz) from public, anon, authenticated;

grant execute on function public.create_automation_api_connection(uuid,text,text,text,text,text) to service_role;
grant execute on function public.delete_automation_api_connection(uuid,uuid) to service_role;
grant execute on function public.get_automation_api_connection(uuid,uuid) to service_role;
grant execute on function public.list_automation_api_connections(uuid) to service_role;
grant execute on function public.get_social_automation_refresh_details(uuid,uuid) to service_role;
grant execute on function public.save_social_automation_refreshed_tokens(uuid,uuid,text,text,timestamptz,timestamptz) to service_role;
