-- Allow only the trusted account-deletion service to list a user's owned Storage objects.
-- File deletion itself remains through the Supabase Storage API.
create or replace function public.list_account_storage_objects(p_user_id uuid)
returns table(bucket_id text, name text)
language sql
security definer
set search_path = ''
as $function$
  select o.bucket_id::text, o.name::text
  from storage.objects o
  where o.owner_id = p_user_id::text
    and coalesce(auth.role(), '') = 'service_role';
$function$;

revoke all on function public.list_account_storage_objects(uuid) from public, anon, authenticated;
grant execute on function public.list_account_storage_objects(uuid) to service_role;

notify pgrst, 'reload schema';
