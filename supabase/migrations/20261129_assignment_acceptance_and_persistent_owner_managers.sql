-- Server-checked assignment decisions, invitation responses and manager permissions.

CREATE OR REPLACE FUNCTION public.request_standalone_task_assignments(p_task_id text, p_assignee_ids text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_task jsonb;
  v_project_id text;
  v_requested text[];
  v_accepted text[];
  v_pending text[];
  v_declined text[];
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before assigning this task.' using errcode = '42501'; end if;
  select d.data into v_task from public.docs d where d.path = 'standaloneTasks/' || p_task_id;
  if v_task is null then raise exception 'Task not found.' using errcode = 'P0002'; end if;
  v_project_id := v_task->>'projectId';
  if not private.can_manage_standalone_project(v_project_id) then
    raise exception 'Only the project owner or an approved manager can assign tasks.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.docs p
    where p.path = 'standaloneProjects/' || v_project_id and p.data->>'status' = 'active'
  ) or v_task->>'status' = 'done' then
    raise exception 'Reopen the project or task before changing assignments.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct x order by x), array[]::text[]) into v_requested
  from unnest(coalesce(p_assignee_ids, array[]::text[])) as x;
  if cardinality(v_requested) > 250
     or not private.are_valid_standalone_assignees(v_project_id, to_jsonb(v_requested), null) then
    raise exception 'Choose active project contributors, managers or the owner.' using errcode = '22023';
  end if;

  select coalesce(array_agg(x order by x), array[]::text[]) into v_accepted
  from unnest(v_requested) x
  where x = any(coalesce(
    array(select jsonb_array_elements_text(v_task->'assigneeIds')),
    array[]::text[]
  ))
  or (cardinality(coalesce(array(select jsonb_array_elements_text(v_task->'assigneeIds')), array[]::text[])) = 0
      and x = v_task->>'assigneeId');

  select coalesce(array_agg(x order by x), array[]::text[]) into v_pending
  from unnest(v_requested) x where not (x = any(v_accepted));

  select coalesce(array_agg(x order by x), array[]::text[]) into v_declined
  from unnest(coalesce(array(select jsonb_array_elements_text(v_task->'declinedAssigneeIds')), array[]::text[])) x
  where x = any(v_requested) and not (x = any(v_pending));

  update public.docs d
  set data = jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(v_task, '{assigneeIds}', to_jsonb(v_accepted), true),
        '{assigneeId}', coalesce(to_jsonb(v_accepted[1]), 'null'::jsonb), true
      ),
      '{pendingAssigneeIds}', to_jsonb(v_pending), true
    ),
    '{declinedAssigneeIds}', to_jsonb(v_declined), true
  ) || jsonb_build_object('updatedAt', v_now),
  updated_at = now()
  where d.path = 'standaloneTasks/' || p_task_id;

  return jsonb_build_object('ok', true, 'assigneeIds', to_jsonb(v_accepted), 'pendingAssigneeIds', to_jsonb(v_pending));
end;
$function$


CREATE OR REPLACE FUNCTION public.respond_standalone_task_assignment(p_task_id text, p_response text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_task jsonb;
  v_project_id text;
  v_pending text[];
  v_accepted text[];
  v_declined text[];
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before responding to this assignment.' using errcode = '42501'; end if;
  if p_response not in ('accepted','declined') then raise exception 'Choose accept or decline.' using errcode = '22023'; end if;
  select d.data into v_task from public.docs d where d.path = 'standaloneTasks/' || p_task_id;
  if v_task is null then raise exception 'Task not found.' using errcode = 'P0002'; end if;
  v_project_id := v_task->>'projectId';
  v_pending := coalesce(array(select jsonb_array_elements_text(v_task->'pendingAssigneeIds')), array[]::text[]);
  if not (v_uid = any(v_pending)) then raise exception 'There is no pending assignment for your account.' using errcode = '42501'; end if;
  if not private.is_standalone_project_member(v_project_id, array['owner','manager','contributor']::text[]) then
    raise exception 'You need active contributor access to accept this task.' using errcode = '42501';
  end if;

  v_pending := array_remove(v_pending, v_uid);
  v_accepted := coalesce(array(select jsonb_array_elements_text(v_task->'assigneeIds')), array[]::text[]);
  v_declined := coalesce(array(select jsonb_array_elements_text(v_task->'declinedAssigneeIds')), array[]::text[]);
  if p_response = 'accepted' then
    if not (v_uid = any(v_accepted)) then v_accepted := array_append(v_accepted, v_uid); end if;
    v_declined := array_remove(v_declined, v_uid);
  else
    v_declined := array_append(array_remove(v_declined, v_uid), v_uid);
  end if;

  update public.docs d
  set data = jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(v_task, '{assigneeIds}', to_jsonb(v_accepted), true),
        '{assigneeId}', coalesce(to_jsonb(v_accepted[1]), 'null'::jsonb), true
      ),
      '{pendingAssigneeIds}', to_jsonb(v_pending), true
    ),
    '{declinedAssigneeIds}', to_jsonb(v_declined), true
  ) || jsonb_build_object('updatedAt', v_now),
  updated_at = now()
  where d.path = 'standaloneTasks/' || p_task_id;

  return jsonb_build_object('ok', true, 'response', p_response, 'assigneeIds', to_jsonb(v_accepted));
end;
$function$


CREATE OR REPLACE FUNCTION public.respond_standalone_project_invitation(p_project_id text, p_response text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_path text;
  v_member jsonb;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_status text;
begin
  if v_uid is null then raise exception 'Sign in before responding to this invitation.' using errcode = '42501'; end if;
  if p_response not in ('accepted','declined') then raise exception 'Choose accept or decline.' using errcode = '22023'; end if;
  v_path := 'standaloneProjectMembers/' || p_project_id || '__' || v_uid;
  select d.data into v_member from public.docs d where d.path = v_path;
  if v_member is null or v_member->>'status' <> 'invited' or v_member->>'userId' <> v_uid then
    raise exception 'This invitation is no longer pending.' using errcode = '42501';
  end if;
  v_status := case when p_response = 'accepted' then 'active' else 'removed' end;

  update public.docs d
  set data = (v_member - 'status') || jsonb_build_object(
    'status', v_status,
    'updatedAt', v_now,
    'invitationDecision', p_response,
    'invitationRespondedAt', v_now
  ),
  updated_at = now()
  where d.path = v_path;

  return jsonb_build_object('ok', true, 'status', v_status, 'response', p_response);
end;
$function$


CREATE OR REPLACE FUNCTION public.leave_standalone_project(p_project_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_path text;
  v_member jsonb;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before leaving this project.' using errcode = '42501'; end if;
  v_path := 'standaloneProjectMembers/' || p_project_id || '__' || v_uid;
  select d.data into v_member from public.docs d where d.path = v_path;
  if v_member is null or v_member->>'status' <> 'active' or v_member->>'userId' <> v_uid then
    raise exception 'You are not an active member of this project.' using errcode = '42501';
  end if;
  if v_member->>'role' = 'owner' or exists (
    select 1 from public.docs p where p.path = 'standaloneProjects/' || p_project_id and p.data->>'createdBy' = v_uid
  ) then raise exception 'The project owner must transfer ownership before leaving.' using errcode = '42501'; end if;

  update public.docs d
  set data = jsonb_set(
    jsonb_set(
      v_member || jsonb_build_object('updatedAt', v_now, 'status', 'removed', 'leftAt', v_now),
      '{role}', to_jsonb(case when v_member->>'role' = 'manager' then 'contributor' else coalesce(v_member->>'role','contributor') end), true
    ),
    '{managerApplication}', case
      when v_member->>'role' = 'manager' then jsonb_build_object('status','declined','revokedBy',v_uid,'revokedAt',v_now)
      else coalesce(v_member->'managerApplication','{}'::jsonb)
    end, true
  ),
  updated_at = now()
  where d.path = v_path;

  return jsonb_build_object('ok', true, 'status', 'removed');
end;
$function$


CREATE OR REPLACE FUNCTION public.remove_standalone_project_member(p_project_id text, p_user_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_path text;
  v_project jsonb;
  v_member jsonb;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_is_owner boolean;
begin
  if v_uid is null then raise exception 'Sign in before removing a teammate.' using errcode = '42501'; end if;
  select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || p_project_id;
  if v_project is null then raise exception 'Project not found.' using errcode = 'P0002'; end if;
  v_is_owner := v_project->>'createdBy' = v_uid;
  if not v_is_owner and not private.can_manage_standalone_project(p_project_id) then
    raise exception 'Only the project owner or an approved project manager can remove teammates.' using errcode = '42501';
  end if;
  v_path := 'standaloneProjectMembers/' || p_project_id || '__' || p_user_id;
  select d.data into v_member from public.docs d where d.path = v_path;
  if v_member is null or v_member->>'projectId' <> p_project_id or p_user_id = v_uid or v_member->>'role' = 'owner' then
    raise exception 'This teammate cannot be removed.' using errcode = '42501';
  end if;
  if v_member->>'role' = 'manager' and not v_is_owner then
    raise exception 'Only the project owner can remove an appointed manager.' using errcode = '42501';
  end if;

  update public.docs d
  set data = jsonb_set(
    jsonb_set(
      jsonb_set(
        v_member || jsonb_build_object('status','removed','updatedAt',v_now,'removedBy',v_uid,'removedAt',v_now),
        '{role}', to_jsonb(case when v_member->>'role' = 'manager' then 'contributor' else coalesce(v_member->>'role','contributor') end), true
      ),
      '{managerApplication}', case
        when v_member->>'role' = 'manager' then jsonb_build_object('status','declined','revokedBy',v_uid,'revokedAt',v_now)
        else coalesce(v_member->'managerApplication','{}'::jsonb)
      end, true
    ),
    '{pendingAssigneeIds}', '[]'::jsonb, true
  ),
  updated_at = now()
  where d.path = v_path;

  return jsonb_build_object('ok', true, 'status', 'removed');
end;
$function$


CREATE OR REPLACE FUNCTION public.appoint_standalone_project_manager(p_project_id text, p_user_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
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
$function$


CREATE OR REPLACE FUNCTION public.request_collaboration_milestone_assignments(p_milestone_id text, p_assignee_ids text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_milestone jsonb;
  v_project_id text;
  v_linked_workspace_id text;
  v_requested text[];
  v_accepted text[];
  v_pending text[];
  v_declined text[];
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before assigning this milestone.' using errcode = '42501'; end if;
  select d.data into v_milestone from public.docs d where d.path = 'milestones/' || p_milestone_id;
  if v_milestone is null then raise exception 'Milestone not found.' using errcode = 'P0002'; end if;
  v_project_id := v_milestone->>'projectId';
  if not exists (
    select 1 from public.docs p
    where p.path = 'projects/' || v_project_id and p.data->>'status' = 'active' and p.data->>'ideaId' = v_project_id
  ) then raise exception 'This project is not active.' using errcode = '42501'; end if;

  select w.data->>'id' into v_linked_workspace_id
  from public.docs w
  where w.path = 'standaloneProjects/' || (w.data->>'id')
    and w.data->>'status' = 'active'
    and w.data->>'linkedIdeaId' = v_project_id
    and coalesce(w.data->>'linkedIdeaProjectId',w.data->>'linkedIdeaId') = v_project_id
  order by coalesce((w.data->>'updatedAt')::bigint,(w.data->>'at')::bigint,0) desc
  limit 1;

  if not private.can_manage_community(private.idea_community_id(v_project_id))
     and (v_linked_workspace_id is null or not private.can_manage_standalone_project(v_linked_workspace_id)) then
    raise exception 'Only the community owner or linked workspace manager can assign milestones.' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct x order by x),array[]::text[]) into v_requested
  from unnest(coalesce(p_assignee_ids,array[]::text[])) as x;
  if cardinality(v_requested) > 250
     or exists (
       select 1 from unnest(v_requested) candidate
       where not private.is_valid_collaboration_assignee(v_project_id,candidate)
     ) then
    raise exception 'Choose current members of this collaboration team.' using errcode = '22023';
  end if;

  select coalesce(array_agg(x order by x),array[]::text[]) into v_accepted
  from unnest(v_requested) x
  where x = any(coalesce(array(select jsonb_array_elements_text(v_milestone->'assigneeIds')),array[]::text[]))
     or (cardinality(coalesce(array(select jsonb_array_elements_text(v_milestone->'assigneeIds')),array[]::text[])) = 0
         and x = v_milestone->>'assigneeId');

  select coalesce(array_agg(x order by x),array[]::text[]) into v_pending
  from unnest(v_requested) x where not (x = any(v_accepted));

  select coalesce(array_agg(x order by x),array[]::text[]) into v_declined
  from unnest(coalesce(array(select jsonb_array_elements_text(v_milestone->'declinedAssigneeIds')),array[]::text[])) x
  where x = any(v_requested) and not (x = any(v_pending));

  update public.docs d
  set data = jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(v_milestone,'{assigneeIds}',to_jsonb(v_accepted),true),
        '{assigneeId}',coalesce(to_jsonb(v_accepted[1]),'null'::jsonb),true
      ),
      '{pendingAssigneeIds}',to_jsonb(v_pending),true
    ),
    '{declinedAssigneeIds}',to_jsonb(v_declined),true
  ) || jsonb_build_object('updatedAt',v_now),
  updated_at = now()
  where d.path = 'milestones/' || p_milestone_id;

  return jsonb_build_object('ok',true,'assigneeIds',to_jsonb(v_accepted),'pendingAssigneeIds',to_jsonb(v_pending));
end;
$function$


CREATE OR REPLACE FUNCTION public.respond_collaboration_milestone_assignment(p_milestone_id text, p_response text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_milestone jsonb;
  v_project_id text;
  v_pending text[];
  v_accepted text[];
  v_declined text[];
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before responding to this assignment.' using errcode = '42501'; end if;
  if p_response not in ('accepted','declined') then raise exception 'Choose accept or decline.' using errcode = '22023'; end if;
  select d.data into v_milestone from public.docs d where d.path = 'milestones/' || p_milestone_id;
  if v_milestone is null then raise exception 'Milestone not found.' using errcode = 'P0002'; end if;
  v_project_id := v_milestone->>'projectId';
  v_pending := coalesce(array(select jsonb_array_elements_text(v_milestone->'pendingAssigneeIds')),array[]::text[]);
  if not (v_uid = any(v_pending)) then raise exception 'There is no pending milestone assignment for your account.' using errcode = '42501'; end if;
  if not private.is_valid_collaboration_assignee(v_project_id,v_uid)
     or not private.is_collaboration_workspace_participant(v_project_id) then
    raise exception 'You no longer have access to this collaboration team.' using errcode = '42501';
  end if;

  v_pending := array_remove(v_pending,v_uid);
  v_accepted := coalesce(array(select jsonb_array_elements_text(v_milestone->'assigneeIds')),array[]::text[]);
  v_declined := coalesce(array(select jsonb_array_elements_text(v_milestone->'declinedAssigneeIds')),array[]::text[]);
  if p_response = 'accepted' then
    if not (v_uid = any(v_accepted)) then v_accepted := array_append(v_accepted,v_uid); end if;
    v_declined := array_remove(v_declined,v_uid);
  else
    v_declined := array_append(array_remove(v_declined,v_uid),v_uid);
  end if;

  update public.docs d
  set data = jsonb_set(
    jsonb_set(
      jsonb_set(
        jsonb_set(v_milestone,'{assigneeIds}',to_jsonb(v_accepted),true),
        '{assigneeId}',coalesce(to_jsonb(v_accepted[1]),'null'::jsonb),true
      ),
      '{pendingAssigneeIds}',to_jsonb(v_pending),true
    ),
    '{declinedAssigneeIds}',to_jsonb(v_declined),true
  ) || jsonb_build_object('updatedAt',v_now),
  updated_at = now()
  where d.path = 'milestones/' || p_milestone_id;

  return jsonb_build_object('ok',true,'response',p_response,'assigneeIds',to_jsonb(v_accepted));
end;
$function$


CREATE OR REPLACE FUNCTION private.guard_standalone_manager_promotion()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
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
    -- The owner can approve a direct appointment in the same update.
    if (select auth.uid())::text = v_project_creator
       and NEW.data->'managerApplication'->>'status' = 'approved'
       and NEW.data->'managerApplication'->>'approvedBy' = v_project_creator
       and NEW.data->'managerApplication'->>'appointmentSource' = 'owner_appointment' then
      return NEW;
    end if;

    -- The invitee may accept a previously issued, owner-authenticated offer.
    if (select auth.uid())::text = v_user_id
       and OLD.data->'managerApplication'->>'status' = 'offered'
       and OLD.data->'managerApplication'->>'offeredBy' = v_project_creator
       and NEW.data->'managerApplication'->>'status' = 'approved'
       and NEW.data->'managerApplication'->>'approvedBy' = v_project_creator
       and NEW.data->'managerApplication'->>'appointmentSource' = 'owner_appointment' then
      return NEW;
    end if;

    -- Preserve the independently earned manager pathway.
    if (select auth.uid())::text is distinct from v_project_creator
       or OLD.data->'managerApplication'->>'status' is distinct from 'pending'
       or NEW.data->'managerApplication'->>'status' is distinct from 'approved'
       or NEW.data->'managerApplication'->>'approvedBy' is distinct from v_project_creator
       or private.standalone_manager_delivery_count(v_project_id, v_user_id) < 3 then
      raise exception 'Manager access requires an accepted owner appointment or 3 different approved assigned deliveries and the project owner’s approval.'
        using errcode = '42501';
    end if;
  end if;

  return NEW;
end;
$function$


revoke all on function public.request_standalone_task_assignments(text,text[]) from public, anon;
grant execute on function public.request_standalone_task_assignments(text,text[]) to authenticated;
revoke all on function public.respond_standalone_task_assignment(text,text) from public, anon;
grant execute on function public.respond_standalone_task_assignment(text,text) to authenticated;
revoke all on function public.respond_standalone_project_invitation(text,text) from public, anon;
grant execute on function public.respond_standalone_project_invitation(text,text) to authenticated;
revoke all on function public.leave_standalone_project(text) from public, anon;
grant execute on function public.leave_standalone_project(text) to authenticated;
revoke all on function public.remove_standalone_project_member(text,text) from public, anon;
grant execute on function public.remove_standalone_project_member(text,text) to authenticated;
revoke all on function public.appoint_standalone_project_manager(text,text) from public, anon;
grant execute on function public.appoint_standalone_project_manager(text,text) to authenticated;
revoke all on function public.request_collaboration_milestone_assignments(text,text[]) from public, anon;
grant execute on function public.request_collaboration_milestone_assignments(text,text[]) to authenticated;
revoke all on function public.respond_collaboration_milestone_assignment(text,text) from public, anon;
grant execute on function public.respond_collaboration_milestone_assignment(text,text) to authenticated;

notify pgrst, 'reload schema';
