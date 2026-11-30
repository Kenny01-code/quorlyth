-- Let the server-only automation credential broker reuse provider-authorized OAuth accounts.
create or replace function public.get_automation_api_connection(
  p_user_id uuid,
  p_connection_id uuid
)
returns table(
  id uuid,
  name text,
  base_url text,
  auth_header_name text,
  auth_prefix text,
  decrypted_secret text
)
language plpgsql
stable
security definer
set search_path = ''
set row_security = 'off'
as $function$
begin
  if coalesce(current_setting('request.jwt.claim.role', true),'') <> 'service_role' then
    raise exception 'Only the automation worker can access connected account credentials.' using errcode = '42501';
  end if;

  return query
  select c.id,c.name,c.base_url,c.auth_header_name,c.auth_prefix,s.decrypted_secret
  from private.automation_api_connections c
  join vault.decrypted_secrets s on s.id = c.secret_id
  where c.user_id = p_user_id and c.id = p_connection_id and c.status = 'connected'

  union all

  select
    social.id,
    coalesce(nullif(social.account_name,''),social.provider),
    case social.provider
      when 'google' then 'https://www.googleapis.com'
      when 'slack' then 'https://slack.com'
      when 'github' then 'https://api.github.com'
    end,
    'Authorization',
    'Bearer ',
    secret.decrypted_secret
  from private.social_connections social
  join vault.decrypted_secrets secret on secret.id = social.access_secret_id
  where social.user_id = p_user_id
    and social.id = p_connection_id
    and social.provider in ('google','slack','github')
  limit 1;
end;
$function$;

revoke all on function public.get_automation_api_connection(uuid,uuid) from public, anon, authenticated;
grant execute on function public.get_automation_api_connection(uuid,uuid) to service_role;

notify pgrst, 'reload schema';
