-- Permit OAuth sign-in from Automations to return to that authenticated user's workflow builder.
create or replace function public.create_social_oauth_state(
  p_state_hash text,p_user_id uuid,p_provider text,p_pkce_verifier text,p_return_to text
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
    or p_return_to not in (
      'https://quorlyth.vercel.app/settings?tab=social',
      'https://quorlyth.vercel.app/automations'
    ) then
    raise exception 'Invalid OAuth state request' using errcode = '22023';
  end if;
  delete from private.social_oauth_states where user_id = p_user_id and provider = p_provider;
  delete from private.social_oauth_states where expires_at < now();
  insert into private.social_oauth_states(state_hash,user_id,provider,pkce_verifier,return_to,expires_at)
  values(p_state_hash,p_user_id,p_provider,p_pkce_verifier,p_return_to,now()+interval '10 minutes');
  return true;
end;
$function$;
notify pgrst, 'reload schema';
