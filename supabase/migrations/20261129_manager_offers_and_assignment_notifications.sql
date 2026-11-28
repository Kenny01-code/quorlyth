-- Manager appointments require the invitee to accept, and pending assignment requests create inbox notifications.

create or replace function private.guard_standalone_manager_promotion()
returns trigger
language plpgsql
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_project_id text;
  v_project_creator text;
  v_user_id text;
begin
  if NEW.path !~ '^standaloneProjectMembers/[^/]+$' then return NEW; end if;
  v_project_id := coalesce(NEW.data->>'projectId', split_part(split_part(NEW.path,'/',2),'__',1));
  v_user_id := NEW.data->>'userId';
  select d.data->>'createdBy' into v_project_creator
  from public.docs d where d.path = 'standaloneProjects/' || v_project_id;

  if TG_OP = 'INSERT' and NEW.data->>'role' = 'manager' then
    raise exception 'Manager access must be granted by the project owner after an explicit appointment or approved application.'
      using errcode = '42501';
  end if;

  if TG_OP = 'UPDATE' and NEW.data->>'role' = 'manager'
     and OLD.data->>'role' is distinct from 'manager' then
    if (select auth.uid())::text = v_project_creator
       and NEW.data->'managerApplication'->>'status' = 'approved'
       and NEW.data->'managerApplication'->>'approvedBy' = v_project_creator
       and NEW.data->'managerApplication'->>'appointmentSource' = 'owner_appointment' then
      return NEW;
    end if;

    if (select auth.uid())::text = v_user_id
       and OLD.data->'managerApplication'->>'status' = 'offered'
       and OLD.data->'managerApplication'->>'offeredBy' = v_project_creator
       and NEW.data->'managerApplication'->>'status' = 'approved'
       and NEW.data->'managerApplication'->>'approvedBy' = v_project_creator
       and NEW.data->'managerApplication'->>'appointmentSource' = 'owner_appointment' then
      return NEW;
    end if;

    if (select auth.uid())::text is distinct from v_project_creator
       or OLD.data->'managerApplication'->>'status' is distinct from 'pending'
       or NEW.data->'managerApplication'->>'status' is distinct from 'approved'
       or NEW.data->'managerApplication'->>'approvedBy' is distinct from v_project_creator
       or private.standalone_manager_delivery_count(v_project_id, v_user_id) < 3 then
      raise exception 'Manager access requires an accepted owner appointment or 3 different approved assigned deliveries and the project owner''s approval.'
        using errcode = '42501';
    end if;
  end if;
  return NEW;
end;
$function$;

create or replace function public.appoint_standalone_project_manager(p_project_id text, p_user_id text)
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
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before offering a manager role.' using errcode = '42501'; end if;
  select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || p_project_id;
  if v_project is null or v_project->>'createdBy' <> v_uid then
    raise exception 'Only the project owner can offer a manager role.' using errcode = '42501';
  end if;
  v_path := 'standaloneProjectMembers/' || p_project_id || '__' || p_user_id;
  select d.data into v_member from public.docs d where d.path = v_path;
  if v_member is null or v_member->>'projectId' <> p_project_id
     or v_member->>'status' <> 'active'
     or v_member->>'role' not in ('contributor','viewer') then
    raise exception 'The person must accept their project invitation before you offer manager access.' using errcode = '42501';
  end if;
  if v_member->'managerApplication'->>'status' = 'offered' then
    raise exception 'A manager invitation is already awaiting their response.' using errcode = '23505';
  end if;

  update public.docs d
  set data = v_member || jsonb_build_object(
    'managerApplication', jsonb_build_object(
      'status','offered',
      'offeredBy',v_uid,
      'offeredAt',v_now,
      'appointmentSource','owner_appointment',
      'message','The project owner invited you to become a manager.'
    ),
    'updatedAt',v_now
  ),
  updated_at = now()
  where d.path = v_path;

  perform private.emit_quorlyth_notification(
    p_user_id,
    'standalone-manager-offer:' || p_project_id || ':' || v_now::text,
    'workspace',
    'invite',
    'You have been invited to become a project manager in "' || coalesce(v_project->>'title','a project') || '". Accept or decline in the Team section.',
    p_project_id,
    p_project_id,
    v_now
  );
  return jsonb_build_object('ok',true,'userId',p_user_id,'status','offered');
end;
$function$;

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
    coalesce(v_member->>'userId','A teammate') || case when p_response = 'accepted' then ' accepted your project manager invitation.' else ' declined your project manager invitation.' end,
    p_project_id,
    p_project_id,
    v_now
  );
  return jsonb_build_object('ok',true,'response',p_response,'role',case when p_response = 'accepted' then 'manager' else v_member->>'role' end);
end;
$function$;

create or replace function private.notify_pending_standalone_assignments()
returns trigger
language plpgsql
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_actor text;
  v_recipient text;
  v_project_id text;
  v_project jsonb;
  v_title text;
  v_at bigint;
  v_event text;
begin
  if TG_OP = 'DELETE' then return OLD; end if;
  if NEW.path !~ '^(standaloneTasks|milestones)/[^/]+$' then return NEW; end if;

  v_actor := coalesce((select auth.uid())::text,nullif(NEW.data->>'createdBy',''),nullif(NEW.data->>'authorId',''));
  v_at := coalesce(nullif(NEW.data->>'updatedAt','')::bigint,nullif(NEW.data->>'at','')::bigint,(extract(epoch from clock_timestamp())*1000)::bigint);

  if NEW.path like 'standaloneTasks/%' then
    if TG_OP = 'UPDATE' and OLD.data->'pendingAssigneeIds' is not distinct from NEW.data->'pendingAssigneeIds' then return NEW; end if;
    v_project_id := NEW.data->>'projectId';
    select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || v_project_id;
    v_title := coalesce(NEW.data->>'title','a task');
    v_event := 'task-assignment-request:' || NEW.path || ':' || v_at::text;
    for v_recipient in
      select distinct jsonb_array_elements_text(
        case when jsonb_typeof(NEW.data->'pendingAssigneeIds')='array' then NEW.data->'pendingAssigneeIds' else '[]'::jsonb end
      )
    loop
      perform private.emit_quorlyth_notification(
        v_recipient,v_event || ':' || v_recipient,'task','invite',
        'You were asked to take on "' || v_title || '" in "' || coalesce(v_project->>'title','your project') || '". Accept or decline the assignment in your workspace.',
        split_part(NEW.path,'/',2),v_project_id,v_at
      );
    end loop;
    return NEW;
  end if;

  if TG_OP = 'UPDATE' and OLD.data->'pendingAssigneeIds' is not distinct from NEW.data->'pendingAssigneeIds' then return NEW; end if;
  v_project_id := NEW.data->>'projectId';
  select d.data into v_project from public.docs d where d.path = 'projects/' || v_project_id;
  v_title := coalesce(NEW.data->>'title','a milestone');
  v_event := 'milestone-assignment-request:' || NEW.path || ':' || v_at::text;
  for v_recipient in
    select distinct jsonb_array_elements_text(
      case when jsonb_typeof(NEW.data->'pendingAssigneeIds')='array' then NEW.data->'pendingAssigneeIds' else '[]'::jsonb end
    )
  loop
    perform private.emit_quorlyth_notification(
      v_recipient,v_event || ':' || v_recipient,'milestone','invite',
      'You were asked to take responsibility for "' || v_title || '" in "' || coalesce(v_project->>'title','your collaboration project') || '". Accept or decline the assignment in the project.',
      split_part(NEW.path,'/',2),v_project_id,v_at
    );
  end loop;
  return NEW;
end;
$function$;

drop trigger if exists docs_notify_pending_standalone_assignments on public.docs;
create trigger docs_notify_pending_standalone_assignments
after insert or update on public.docs
for each row execute function private.notify_pending_standalone_assignments();

revoke all on function public.respond_standalone_manager_appointment(text,text) from public, anon;
grant execute on function public.respond_standalone_manager_appointment(text,text) to authenticated;
notify pgrst, 'reload schema';
