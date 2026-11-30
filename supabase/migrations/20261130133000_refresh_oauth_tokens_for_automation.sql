-- Keep Google, Slack and GitHub OAuth credentials fresh for persistent workflows.
create or replace function public.get_social_automation_refresh_details(
  p_user_id uuid,
  p_connection_id uuid
)
returns table(
  provider text,
  refresh_token text,
  token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  client_id text,
  client_secret text
)
language plpgsql
stable
security definer
set search_path = ''
set row_security = 'off'
as $function$
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the automation worker can inspect OAuth refresh credentials.' using errcode = '42501';
  end if;

  return query
  select
    connection.provider,
    refresh.decrypted_secret,
    connection.token_expires_at,
    connection.refresh_token_expires_at,
    client_id.decrypted_secret,
    client_secret.decrypted_secret
  from private.social_connections connection
  left join vault.decrypted_secrets refresh on refresh.id = connection.refresh_secret_id
  left join vault.decrypted_secrets client_id on client_id.name = 'social_oauth_' || connection.provider || '_client_id'
  left join vault.decrypted_secrets client_secret on client_secret.name = 'social_oauth_' || connection.provider || '_client_secret'
  where connection.user_id = p_user_id
    and connection.id = p_connection_id
    and connection.provider in ('google','slack','github');
end;
$function$;

create or replace function public.save_social_automation_refreshed_tokens(
  p_user_id uuid,
  p_connection_id uuid,
  p_access_token text,
  p_refresh_token text,
  p_token_expires_at timestamptz,
  p_refresh_token_expires_at timestamptz default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  connection_row record;
  access_name text;
  refresh_name text;
  next_refresh_id uuid;
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the automation worker can update OAuth tokens.' using errcode = '42501';
  end if;
  if p_access_token is null or length(p_access_token) < 8 or length(p_access_token) > 10000 then
    raise exception 'The provider returned an invalid access token.' using errcode = '22023';
  end if;

  select connection.id,connection.provider,connection.access_secret_id,connection.refresh_secret_id
  into connection_row
  from private.social_connections connection
  where connection.user_id = p_user_id
    and connection.id = p_connection_id
    and connection.provider in ('google','slack','github')
  for update;
  if not found then raise exception 'The OAuth connection no longer exists.' using errcode = 'P0002'; end if;

  access_name := 'social_connection_' || replace(p_connection_id::text,'-','') || '_access';
  refresh_name := 'social_connection_' || replace(p_connection_id::text,'-','') || '_refresh';
  perform vault.update_secret(connection_row.access_secret_id,p_access_token,access_name,'Encrypted access token for a Quorlyth connected account');

  next_refresh_id := connection_row.refresh_secret_id;
  if nullif(p_refresh_token,'') is not null then
    if next_refresh_id is null then
      perform vault.create_secret(p_refresh_token,refresh_name,'Encrypted refresh token for a Quorlyth connected account');
      select id into next_refresh_id from vault.secrets where name = refresh_name;
    else
      perform vault.update_secret(next_refresh_id,p_refresh_token,refresh_name,'Encrypted refresh token for a Quorlyth connected account');
    end if;
  end if;

  update private.social_connections
  set refresh_secret_id = next_refresh_id,
      token_expires_at = p_token_expires_at,
      refresh_token_expires_at = coalesce(p_refresh_token_expires_at,refresh_token_expires_at),
      updated_at = now()
  where id = p_connection_id and user_id = p_user_id;

  return true;
end;
$function$;

revoke all on function public.get_social_automation_refresh_details(uuid,uuid) from public,anon,authenticated;
revoke all on function public.save_social_automation_refreshed_tokens(uuid,uuid,text,text,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.get_social_automation_refresh_details(uuid,uuid) to service_role;
grant execute on function public.save_social_automation_refreshed_tokens(uuid,uuid,text,text,timestamptz,timestamptz) to service_role;

notify pgrst, 'reload schema';
