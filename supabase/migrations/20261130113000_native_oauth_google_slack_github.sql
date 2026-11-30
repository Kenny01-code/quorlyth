-- Extend the existing encrypted OAuth connection system for Google, Slack and GitHub.
alter table private.social_connections
  drop constraint if exists social_connections_provider_check;
alter table private.social_connections
  add constraint social_connections_provider_check
  check (provider = any (array[
    'x','linkedin','facebook','instagram','pinterest','google','slack','github'
  ]::text[]));

create or replace function public.create_social_oauth_state(
  p_state_hash text,
  p_user_id uuid,
  p_provider text,
  p_pkce_verifier text,
  p_return_to text
)
returns boolean
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $function$
begin
  if p_state_hash !~ '^[a-f0-9]{64}$'
    or p_user_id is null
    or p_provider not in ('x','linkedin','meta','pinterest','google','slack','github')
    or p_return_to <> 'https://quorlyth.vercel.app/settings?tab=social' then
    raise exception 'Invalid OAuth state request' using errcode = '22023';
  end if;
  delete from private.social_oauth_states where user_id = p_user_id and provider = p_provider;
  delete from private.social_oauth_states where expires_at < now();
  insert into private.social_oauth_states(state_hash,user_id,provider,pkce_verifier,return_to,expires_at)
  values(p_state_hash,p_user_id,p_provider,p_pkce_verifier,p_return_to,now()+interval '10 minutes');
  return true;
end;
$function$;

create or replace function public.get_social_oauth_provider_config(p_provider text)
returns table(client_id text, client_secret text)
language sql
stable
security definer
set search_path = ''
set row_security = 'off'
as $function$
  select
    max(secret.decrypted_secret) filter (where secret.name = 'social_oauth_' || p_provider || '_client_id'),
    max(secret.decrypted_secret) filter (where secret.name = 'social_oauth_' || p_provider || '_client_secret')
  from vault.decrypted_secrets secret
  where p_provider in ('x','linkedin','meta','pinterest','google','slack','github')
    and secret.name in (
      'social_oauth_' || p_provider || '_client_id',
      'social_oauth_' || p_provider || '_client_secret'
    );
$function$;

create or replace function public.store_social_oauth_provider_config(
  p_provider text,
  p_client_id text,
  p_client_secret text
)
returns boolean
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  client_name text;
  secret_name text;
  existing_id uuid;
begin
  if p_provider not in ('x','linkedin','meta','pinterest','google','slack','github')
    or length(trim(coalesce(p_client_id,''))) < 3
    or length(trim(coalesce(p_client_id,''))) > 300
    or length(trim(coalesce(p_client_secret,''))) < 8
    or length(trim(coalesce(p_client_secret,''))) > 2000 then
    raise exception 'Provider credentials are incomplete or invalid' using errcode = '22023';
  end if;

  client_name := 'social_oauth_' || p_provider || '_client_id';
  secret_name := 'social_oauth_' || p_provider || '_client_secret';

  select id into existing_id from vault.secrets where name = client_name;
  if existing_id is null then
    perform vault.create_secret(trim(p_client_id),client_name,'Quorlyth ' || p_provider || ' OAuth client ID');
  else
    perform vault.update_secret(existing_id,trim(p_client_id),client_name,'Quorlyth ' || p_provider || ' OAuth client ID');
  end if;

  existing_id := null;
  select id into existing_id from vault.secrets where name = secret_name;
  if existing_id is null then
    perform vault.create_secret(trim(p_client_secret),secret_name,'Quorlyth ' || p_provider || ' OAuth client secret');
  else
    perform vault.update_secret(existing_id,trim(p_client_secret),secret_name,'Quorlyth ' || p_provider || ' OAuth client secret');
  end if;

  return true;
end;
$function$;

create or replace function public.upsert_social_connection(
  p_user_id uuid,
  p_provider text,
  p_provider_account_id text,
  p_account_name text,
  p_username text,
  p_access_token text,
  p_refresh_token text,
  p_token_expires_at timestamptz,
  p_refresh_token_expires_at timestamptz,
  p_scopes text[],
  p_metadata jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = 'off'
as $function$
declare
  connection_id uuid;
  access_name text;
  refresh_name text;
  access_id uuid;
  refresh_id uuid;
begin
  if p_user_id is null
    or p_provider not in ('x','linkedin','facebook','instagram','pinterest','google','slack','github')
    or nullif(trim(coalesce(p_provider_account_id,'')),'') is null
    or length(p_provider_account_id) > 220
    or nullif(p_access_token,'') is null
    or length(p_access_token) > 10000
    or (p_refresh_token is not null and length(p_refresh_token) > 10000) then
    raise exception 'Invalid connected account data' using errcode = '22023';
  end if;

  select connection.id,connection.access_secret_id,connection.refresh_secret_id
  into connection_id,access_id,refresh_id
  from private.social_connections connection
  where connection.user_id=p_user_id
    and connection.provider=p_provider
    and connection.provider_account_id=p_provider_account_id
  for update;

  if connection_id is null then connection_id := gen_random_uuid(); end if;

  access_name := 'social_connection_' || replace(connection_id::text,'-','') || '_access';
  refresh_name := 'social_connection_' || replace(connection_id::text,'-','') || '_refresh';

  if access_id is null then
    perform vault.create_secret(p_access_token,access_name,'Encrypted access token for a Quorlyth connected account');
    select id into access_id from vault.secrets where name=access_name;
  else
    perform vault.update_secret(access_id,p_access_token,access_name,'Encrypted access token for a Quorlyth connected account');
  end if;

  if nullif(p_refresh_token,'') is not null then
    if refresh_id is null then
      perform vault.create_secret(p_refresh_token,refresh_name,'Encrypted refresh token for a Quorlyth connected account');
      select id into refresh_id from vault.secrets where name=refresh_name;
    else
      perform vault.update_secret(refresh_id,p_refresh_token,refresh_name,'Encrypted refresh token for a Quorlyth connected account');
    end if;
  elsif refresh_id is not null then
    delete from vault.secrets where id=refresh_id;
    refresh_id := null;
  end if;

  insert into private.social_connections(
    id,user_id,provider,provider_account_id,account_name,username,
    access_secret_id,refresh_secret_id,token_expires_at,refresh_token_expires_at,
    scopes,metadata,updated_at
  )
  values(
    connection_id,p_user_id,p_provider,p_provider_account_id,
    left(coalesce(p_account_name,''),180),left(coalesce(p_username,''),180),
    access_id,refresh_id,p_token_expires_at,p_refresh_token_expires_at,
    coalesce(p_scopes,'{}'::text[]),
    case when jsonb_typeof(p_metadata)='object' then p_metadata else '{}'::jsonb end,
    now()
  )
  on conflict (user_id,provider,provider_account_id) do update set
    account_name=excluded.account_name,
    username=excluded.username,
    access_secret_id=excluded.access_secret_id,
    refresh_secret_id=excluded.refresh_secret_id,
    token_expires_at=excluded.token_expires_at,
    refresh_token_expires_at=excluded.refresh_token_expires_at,
    scopes=excluded.scopes,
    metadata=excluded.metadata,
    updated_at=now();

  return connection_id;
end;
$function$;

notify pgrst, 'reload schema';
