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
