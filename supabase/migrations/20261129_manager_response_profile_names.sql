-- Use a profile name, never a UUID, when notifying the project owner about manager-offer decisions.
create or replace function public.respond_standalone_manager_appointment(p_project_id text, p_response text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_uid text := (select auth.uid())::text;
  v_project jsonb;
  v_member jsonb;
  v_path text;
  v_member_name text;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before responding to a manager invitation.' using errcode = '42501'; end if;
  if p_response not in ('accepted','declined') then raise exception 'Choose accept or decline.' using errcode = '22023'; end if;
  select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || p_project_id;
  if v_project is null then raise exception 'Project not found.' using errcode = 'P0002'; end if;
  v_path := 'standaloneProjectMembers/' || p_project_id || '__' || v_uid;
  select d.data into v_member from public.docs d where d.path = v_path;
  if v_member is null or v_member->>'userId' <> v_uid or v_member->>'status' <> 'active'
     or v_member->'managerApplication'->>'status' <> 'offered'
     or v_member->'managerApplication'->>'offeredBy' <> v_project->>'createdBy' then
    raise exception 'There is no pending manager invitation for this account.' using errcode = '42501';
  end if;

  select coalesce(
    nullif(d.data->>'name',''),
    nullif(d.data->>'authName',''),
    nullif(d.data->>'displayName','')
  ) into v_member_name
  from public.docs d where d.path = 'profiles/' || v_uid;

  update public.docs d
  set data = case when p_response = 'accepted'
    then jsonb_set(
      v_member || jsonb_build_object('updatedAt',v_now),
      '{role}',to_jsonb('manager'::text),true
    ) || jsonb_build_object(
      'managerApplication',jsonb_build_object(
        'status','approved',
        'approvedBy',v_project->>'createdBy',
        'reviewedBy',v_uid,
        'reviewedAt',v_now,
        'appointmentSource','owner_appointment',
        'message','Accepted an owner-appointed manager role.'
      )
    )
    else v_member || jsonb_build_object(
      'updatedAt',v_now,
      'managerApplication',jsonb_build_object(
        'status','declined',
        'offeredBy',v_project->>'createdBy',
        'offeredAt',v_member->'managerApplication'->'offeredAt',
        'declinedBy',v_uid,
        'declinedAt',v_now,
        'appointmentSource','owner_appointment'
      )
    )
  end,
  updated_at = now()
  where d.path = v_path;

  perform private.emit_quorlyth_notification(
    v_project->>'createdBy',
    'standalone-manager-response:' || p_project_id || ':' || v_uid || ':' || v_now::text,
    'workspace',
    case when p_response = 'accepted' then 'member' else 'decline' end,
    coalesce(v_member_name,'A teammate') || case when p_response = 'accepted' then ' accepted your project manager invitation.' else ' declined your project manager invitation.' end,
    p_project_id,
    p_project_id,
    v_now
  );
  return jsonb_build_object('ok',true,'response',p_response,'role',case when p_response = 'accepted' then 'manager' else v_member->>'role' end);
end;
$function$;

revoke all on function public.respond_standalone_manager_appointment(text,text) from public, anon;
grant execute on function public.respond_standalone_manager_appointment(text,text) to authenticated;
notify pgrst, 'reload schema';
