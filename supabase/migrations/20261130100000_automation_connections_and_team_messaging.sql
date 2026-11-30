-- Quorlyth automation connections and native project messaging.
create table if not exists private.automation_api_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 2 and 80),
  base_url text not null,
  auth_header_name text not null default 'Authorization',
  auth_prefix text not null default 'Bearer ',
  secret_id uuid not null,
  status text not null default 'connected' check (status in ('connected','needs_attention')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique(user_id, name)
);
create index if not exists automation_api_connections_user_idx
  on private.automation_api_connections(user_id, created_at desc);
alter table private.automation_api_connections enable row level security;
revoke all on private.automation_api_connections from public, anon, authenticated, service_role;

create or replace function public.create_automation_api_connection(
  p_user_id uuid,p_name text,p_base_url text,p_auth_header_name text,p_auth_prefix text,p_secret text
)
returns jsonb language plpgsql security definer set search_path = '' set row_security = off
as $function$
declare
  v_id uuid := gen_random_uuid();
  v_secret_id uuid;
  v_name text := left(trim(coalesce(p_name,'')),80);
  v_base_url text := left(trim(coalesce(p_base_url,'')),500);
  v_header text := left(trim(coalesce(p_auth_header_name,'Authorization')),80);
  v_prefix text := left(coalesce(p_auth_prefix,'Bearer '),80);
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the authenticated connection service can save API credentials.' using errcode = '42501';
  end if;
  if p_user_id is null then raise exception 'A signed-in account is required.' using errcode = '22023'; end if;
  if length(v_name) < 2 then raise exception 'Give this connection a name.' using errcode = '22023'; end if;
  if v_base_url !~* '^https://[a-z0-9][a-z0-9.-]*(:[0-9]{1,5})?(/[^?#]*)?/?$'
     or v_base_url ~* '(localhost|\.local|\.internal|metadata\.google\.internal)'
     or v_base_url ~* '^https://(10\.|127\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)' then
    raise exception 'Use a public HTTPS API address, not a local or private network address.' using errcode = '22023';
  end if;
  if v_header !~ '^[A-Za-z0-9!#$%&''*+.^_`|~-]+$'
     or lower(v_header) in ('host','content-length','cookie','set-cookie','connection','transfer-encoding','proxy-authorization') then
    raise exception 'That authentication header name is not allowed.' using errcode = '22023';
  end if;
  if p_secret is null or length(p_secret) < 4 or length(p_secret) > 10000 then
    raise exception 'Enter a valid API token or key.' using errcode = '22023';
  end if;
  v_secret_id := vault.create_secret(p_secret, 'quorlyth-automation-' || v_id::text, 'Encrypted API credential owned by Quorlyth account ' || p_user_id::text, null);
  insert into private.automation_api_connections(id,user_id,name,base_url,auth_header_name,auth_prefix,secret_id)
  values(v_id,p_user_id,v_name,rtrim(v_base_url,'/'),v_header,v_prefix,v_secret_id);
  return jsonb_build_object('id',v_id,'name',v_name,'baseUrl',rtrim(v_base_url,'/'),'authHeaderName',v_header,'status','connected');
exception
  when unique_violation then
    if v_secret_id is not null then delete from vault.secrets where id = v_secret_id; end if;
    raise exception 'A connection with that name already exists. Choose a different name.' using errcode = '23505';
  when others then
    if v_secret_id is not null then delete from vault.secrets where id = v_secret_id; end if;
    raise;
end;
$function$;

create or replace function public.list_automation_api_connections(p_user_id uuid)
returns table(id uuid,name text,base_url text,auth_header_name text,auth_prefix text,status text,created_at timestamptz,last_used_at timestamptz)
language plpgsql stable security definer set search_path = '' set row_security = off
as $function$
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the authenticated connection service can list API connections.' using errcode = '42501';
  end if;
  return query select c.id,c.name,c.base_url,c.auth_header_name,c.auth_prefix,c.status,c.created_at,c.last_used_at
    from private.automation_api_connections c where c.user_id = p_user_id order by c.created_at desc;
end;
$function$;

create or replace function public.get_automation_api_connection(p_user_id uuid,p_connection_id uuid)
returns table(id uuid,name text,base_url text,auth_header_name text,auth_prefix text,decrypted_secret text)
language plpgsql stable security definer set search_path = '' set row_security = off
as $function$
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the automation worker can access API credentials.' using errcode = '42501';
  end if;
  return query select c.id,c.name,c.base_url,c.auth_header_name,c.auth_prefix,s.decrypted_secret
    from private.automation_api_connections c
    join vault.decrypted_secrets s on s.id = c.secret_id
    where c.user_id = p_user_id and c.id = p_connection_id and c.status = 'connected';
end;
$function$;

create or replace function public.delete_automation_api_connection(p_user_id uuid,p_connection_id uuid)
returns boolean language plpgsql security definer set search_path = '' set row_security = off
as $function$
declare v_secret_id uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the authenticated connection service can remove API connections.' using errcode = '42501';
  end if;
  select c.secret_id into v_secret_id from private.automation_api_connections c
    where c.user_id = p_user_id and c.id = p_connection_id;
  if v_secret_id is null then return false; end if;
  delete from private.automation_api_connections where user_id = p_user_id and id = p_connection_id;
  delete from vault.secrets where id = v_secret_id;
  return true;
end;
$function$;

create or replace function public.send_automation_project_message(
  p_owner_id uuid,p_project_id text,p_workflow_id text,p_event_id text,p_message text,p_recipient_ids uuid[] default null
)
returns jsonb language plpgsql security definer set search_path = '' set row_security = off
as $function$
declare
  v_project jsonb;
  v_recipient record;
  v_sent integer := 0;
  v_requested integer := 0;
  v_message text := left(trim(coalesce(p_message,'')),320);
  v_event_key text;
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the automation worker can send workflow messages.' using errcode = '42501';
  end if;
  if p_owner_id is null or nullif(trim(p_project_id),'') is null then
    raise exception 'Choose a project for this message.' using errcode = '22023';
  end if;
  if length(v_message) < 1 then raise exception 'Write a message before sending.' using errcode = '22023'; end if;
  select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || p_project_id;
  if v_project is null or v_project->>'status' <> 'active' then
    raise exception 'This project is not active.' using errcode = '42501';
  end if;
  if not (
    v_project->>'createdBy' = p_owner_id::text
    or exists (
      select 1 from public.docs member
      where member.path = 'standaloneProjectMembers/' || p_project_id || '__' || p_owner_id::text
        and member.data->>'projectId' = p_project_id and member.data->>'userId' = p_owner_id::text
        and member.data->>'status' = 'active' and member.data->>'role' in ('owner','manager')
    )
  ) then
    raise exception 'This workflow owner no longer has permission to message this project.' using errcode = '42501';
  end if;
  v_event_key := 'automation-team-message:' || p_project_id || ':' || coalesce(p_workflow_id,'') || ':' || coalesce(p_event_id,'');
  for v_recipient in
    select distinct member.data->>'userId' as user_id
    from public.docs member
    where member.path like 'standaloneProjectMembers/' || p_project_id || '__%'
      and member.data->>'projectId' = p_project_id and member.data->>'status' = 'active'
      and member.data->>'userId' is not null
      and (p_recipient_ids is null or cardinality(p_recipient_ids) = 0 or (member.data->>'userId')::uuid = any(p_recipient_ids))
      and member.data->>'userId' <> p_owner_id::text
    union
    select p_owner_id::text
    where p_recipient_ids is not null and cardinality(p_recipient_ids) > 0 and p_owner_id = any(p_recipient_ids)
    limit 250
  loop
    perform private.emit_quorlyth_notification(
      v_recipient.user_id,v_event_key || ':' || v_recipient.user_id,'workspace','message',v_message,
      p_project_id,p_project_id,floor(extract(epoch from clock_timestamp()) * 1000)::bigint
    );
    v_sent := v_sent + 1;
  end loop;
  select count(*) into v_requested from public.docs member
    where member.path like 'standaloneProjectMembers/' || p_project_id || '__%'
      and member.data->>'projectId' = p_project_id and member.data->>'status' = 'active'
      and member.data->>'userId' is not null
      and (p_recipient_ids is null or cardinality(p_recipient_ids) = 0 or (member.data->>'userId')::uuid = any(p_recipient_ids));
  return jsonb_build_object('sent',v_sent,'availableRecipients',v_requested,'limit',250);
end;
$function$;

create or replace function public.touch_automation_api_connection(p_user_id uuid,p_connection_id uuid)
returns void language sql security definer set search_path = '' set row_security = 'off'
as $function$
  update private.automation_api_connections set last_used_at = now(),updated_at = now()
    where user_id = p_user_id and id = p_connection_id;
$function$;

revoke all on function public.create_automation_api_connection(uuid,text,text,text,text,text) from public,anon,authenticated;
revoke all on function public.list_automation_api_connections(uuid) from public,anon,authenticated;
revoke all on function public.get_automation_api_connection(uuid,uuid) from public,anon,authenticated;
revoke all on function public.delete_automation_api_connection(uuid,uuid) from public,anon,authenticated;
revoke all on function public.send_automation_project_message(uuid,text,text,text,text,uuid[]) from public,anon,authenticated;
revoke all on function public.touch_automation_api_connection(uuid,uuid) from public,anon,authenticated;
grant execute on function public.create_automation_api_connection(uuid,text,text,text,text,text) to service_role;
grant execute on function public.list_automation_api_connections(uuid) to service_role;
grant execute on function public.get_automation_api_connection(uuid,uuid) to service_role;
grant execute on function public.delete_automation_api_connection(uuid,uuid) to service_role;
grant execute on function public.send_automation_project_message(uuid,text,text,text,text,uuid[]) to service_role;
grant execute on function public.touch_automation_api_connection(uuid,uuid) to service_role;
notify pgrst, 'reload schema';
