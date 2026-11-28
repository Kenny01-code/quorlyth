-- Earned project manager track, secure human evidence reviews, and team polls.

CREATE OR REPLACE FUNCTION private.standalone_manager_delivery_count(p_project_id text, p_user_id text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
  select count(distinct task.data->>'id')::integer
  from public.docs task
  join public.docs artifact
    on artifact.path ~ '^standaloneArtifacts/[^/]+$'
   and artifact.data->>'projectId' = p_project_id
   and artifact.data->>'taskId' = task.data->>'id'
  where task.path ~ '^standaloneTasks/[^/]+$'
    and task.data->>'projectId' = p_project_id
    and task.data->>'status' = 'done'
    and (
      task.data->>'assigneeId' = p_user_id
      or coalesce(task.data->'assigneeIds', '[]'::jsonb) ? p_user_id
    )
    and artifact.data->>'submittedBy' = p_user_id
    and artifact.data->>'status' = 'approved'
    and artifact.data->>'reviewSource' = 'human'
    and artifact.data->>'reviewedByType' = 'human'
    and nullif(artifact.data->>'reviewedBy', '') is not null
    and artifact.data->>'reviewedBy' <> p_user_id;
$function$;

CREATE OR REPLACE FUNCTION private.can_manage_standalone_project(p_project_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
  select p_project_id is not null
    and (select auth.uid()) is not null
    and exists (
      select 1
      from public.docs project
      where project.path = 'standaloneProjects/' || p_project_id
        and project.data->>'id' = p_project_id
        and (
          project.data->>'createdBy' = (select auth.uid())::text
          or exists (
            select 1
            from public.docs member
            where member.path = 'standaloneProjectMembers/' || p_project_id || '__' || (select auth.uid())::text
              and member.data->>'projectId' = p_project_id
              and member.data->>'userId' = (select auth.uid())::text
              and member.data->>'status' = 'active'
              and member.data->>'role' = 'manager'
              and member.data->'managerApplication'->>'status' = 'approved'
              and member.data->'managerApplication'->>'approvedBy' = project.data->>'createdBy'
          )
          or exists (
            select 1
            from public.docs idea
            join public.docs community
              on community.path = 'communities/' || coalesce(idea.data->>'cid','')
            where idea.path = 'ideas/' || coalesce(project.data->>'linkedIdeaId','')
              and (
                community.data->>'ownerId' = (select auth.uid())::text
                or community.data->>'createdBy' = (select auth.uid())::text
              )
          )
        )
    );
$function$;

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
    raise exception 'Manager access must be earned through approved project work and an owner-reviewed application.'
      using errcode = '42501';
  end if;

  if TG_OP = 'UPDATE' and NEW.data->>'role' = 'manager'
     and OLD.data->>'role' is distinct from 'manager' then
    if (select auth.uid())::text is distinct from v_project_creator
       or OLD.data->'managerApplication'->>'status' is distinct from 'pending'
       or NEW.data->'managerApplication'->>'status' is distinct from 'approved'
       or NEW.data->'managerApplication'->>'approvedBy' is distinct from v_project_creator
       or private.standalone_manager_delivery_count(v_project_id, v_user_id) < 3 then
      raise exception 'Manager access requires 3 different approved assigned deliveries and the project owner’s approval.'
        using errcode = '42501';
    end if;
  end if;

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION private.valid_standalone_poll_vote(p_path text, p_data jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_comment_id text;
  v_project_id text;
  v_comment jsonb;
  v_poll jsonb;
  v_options jsonb;
  v_option_count integer;
  v_choice_count integer;
begin
  if v_uid is null or p_data is null or jsonb_typeof(p_data) <> 'object' then return false; end if;
  v_comment_id := p_data->>'commentId';
  v_project_id := p_data->>'projectId';
  if v_comment_id is null or v_project_id is null
     or p_path <> 'standalonePollVotes/' || v_comment_id || '__' || v_uid
     or p_data->>'id' is distinct from split_part(p_path,'/',2)
     or p_data->>'userId' is distinct from v_uid
     or p_data->>'projectId' is distinct from v_project_id
     or coalesce(p_data->>'createdAt','') !~ '^[0-9]{10,16}$'
     or coalesce(p_data->>'updatedAt','') !~ '^[0-9]{10,16}$'
     or jsonb_typeof(p_data->'optionIds') is distinct from 'array' then
    return false;
  end if;

  if not private.is_standalone_project_member(v_project_id, array['owner','manager','contributor','viewer']::text[]) then
    return false;
  end if;

  select d.data into v_comment
  from public.docs d
  where d.path = 'standaloneComments/' || v_comment_id
    and d.data->>'projectId' = v_project_id;
  if v_comment is null or jsonb_typeof(v_comment->'poll') is distinct from 'object' then return false; end if;

  v_poll := v_comment->'poll';
  if coalesce(v_poll->>'closesAt','') ~ '^[0-9]{10,16}$'
     and (v_poll->>'closesAt')::numeric <= floor(extract(epoch from clock_timestamp()) * 1000) then
    return false;
  end if;

  v_options := v_poll->'options';
  if jsonb_typeof(v_options) is distinct from 'array' then return false; end if;
  v_option_count := jsonb_array_length(v_options);
  if v_option_count < 2 or v_option_count > 6 then return false; end if;

  v_choice_count := jsonb_array_length(p_data->'optionIds');
  if v_choice_count < 1 or v_choice_count > 6 then return false; end if;
  if coalesce(v_poll->>'allowMultiple','false') <> 'true' and v_choice_count <> 1 then return false; end if;
  if (
    select count(distinct choice.value)
    from jsonb_array_elements_text(p_data->'optionIds') choice
  ) <> v_choice_count then
    return false;
  end if;
  if exists (
    select 1
    from jsonb_array_elements_text(p_data->'optionIds') choice
    where not exists (
      select 1
      from jsonb_array_elements(v_options) option_item
      where option_item->>'id' = choice.value
    )
  ) then
    return false;
  end if;

  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION private.can_read_standalone_poll_vote(p_path text, p_data jsonb)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
  select p_path ~ '^standalonePollVotes/[^/]+$'
    and p_data->>'id' = split_part(p_path,'/',2)
    and p_data->>'commentId' is not null
    and p_data->>'projectId' is not null
    and private.is_standalone_project_member(
      p_data->>'projectId',
      array['owner','manager','contributor','viewer']::text[]
    );
$function$;

CREATE OR REPLACE FUNCTION private.can_update_standalone_poll_vote(p_path text, p_data jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_old jsonb;
begin
  select d.data into v_old from public.docs d where d.path = p_path;
  if v_old is null
     or p_data->>'id' is distinct from v_old->>'id'
     or p_data->>'projectId' is distinct from v_old->>'projectId'
     or p_data->>'commentId' is distinct from v_old->>'commentId'
     or p_data->>'userId' is distinct from v_old->>'userId'
     or p_data->>'createdAt' is distinct from v_old->>'createdAt' then
    return false;
  end if;
  return private.valid_standalone_poll_vote(p_path, p_data);
end;
$function$;

CREATE OR REPLACE FUNCTION private.can_insert_standalone_poll_vote(p_path text, p_data jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
begin
  if exists (select 1 from public.docs d where d.path = p_path) then
    return private.can_update_standalone_poll_vote(p_path, p_data);
  end if;
  return private.valid_standalone_poll_vote(p_path, p_data);
end;
$function$;

CREATE OR REPLACE FUNCTION public.request_standalone_manager_promotion(p_project_id text, p_message text DEFAULT ''::text)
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
  v_count integer;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_application jsonb;
begin
  if v_uid is null then
    raise exception 'Sign in before applying for project manager.' using errcode = '42501';
  end if;
  if p_project_id is null or p_project_id !~ '^[a-zA-Z0-9_-]{1,160}$' then
    raise exception 'This project is invalid. Refresh and try again.' using errcode = '22023';
  end if;

  select d.data into v_project
  from public.docs d where d.path = 'standaloneProjects/' || p_project_id;
  if v_project is null or v_project->>'status' <> 'active' then
    raise exception 'This project is not accepting manager applications.' using errcode = '42501';
  end if;
  if v_project->>'createdBy' = v_uid then
    raise exception 'The project owner already has manager permissions.' using errcode = '42501';
  end if;

  v_path := 'standaloneProjectMembers/' || p_project_id || '__' || v_uid;
  select d.data into v_member from public.docs d where d.path = v_path;
  if v_member is null or v_member->>'projectId' <> p_project_id
     or v_member->>'userId' <> v_uid or v_member->>'status' <> 'active'
     or v_member->>'role' not in ('contributor','manager') then
    raise exception 'Only active project contributors can apply for manager review.' using errcode = '42501';
  end if;
  if v_member->'managerApplication'->>'status' = 'approved' then
    raise exception 'You are already an earned project manager.' using errcode = '42501';
  end if;
  if v_member->'managerApplication'->>'status' = 'pending' then
    raise exception 'Your manager application is already waiting for the project owner.' using errcode = '42501';
  end if;

  v_count := private.standalone_manager_delivery_count(p_project_id, v_uid);
  if v_count < 3 then
    raise exception 'Complete and receive approval for 3 different assigned project tasks before applying for manager.' using errcode = '42501';
  end if;

  v_application := jsonb_build_object(
    'status', 'pending',
    'requestedAt', v_now,
    'message', left(btrim(coalesce(p_message,'')), 500),
    'qualifyingTaskCount', v_count
  );

  update public.docs
  set data = data || jsonb_build_object('managerApplication', v_application, 'updatedAt', v_now)
  where path = v_path;

  return jsonb_build_object('ok', true, 'status', 'pending', 'qualifyingTaskCount', v_count);
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_standalone_manager_promotion(p_project_id text, p_user_id text, p_status text)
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
  v_count integer;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_application jsonb;
  v_role text;
begin
  if v_uid is null then
    raise exception 'Sign in before reviewing this manager application.' using errcode = '42501';
  end if;
  if p_status not in ('approved','declined') then
    raise exception 'Choose approve or decline for this manager application.' using errcode = '22023';
  end if;
  if p_user_id is null or p_user_id = v_uid then
    raise exception 'The project owner must independently review another teammate.' using errcode = '42501';
  end if;

  select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || p_project_id;
  if v_project is null or v_project->>'createdBy' <> v_uid or v_project->>'status' <> 'active' then
    raise exception 'Only the active project owner can approve a manager promotion.' using errcode = '42501';
  end if;

  v_path := 'standaloneProjectMembers/' || p_project_id || '__' || p_user_id;
  select d.data into v_member from public.docs d where d.path = v_path;
  if v_member is null or v_member->>'projectId' <> p_project_id
     or v_member->>'userId' <> p_user_id or v_member->>'status' <> 'active'
     or v_member->>'role' not in ('contributor','manager')
     or v_member->'managerApplication'->>'status' <> 'pending' then
    raise exception 'This teammate has no pending manager application.' using errcode = '42501';
  end if;

  v_count := private.standalone_manager_delivery_count(p_project_id, p_user_id);
  if v_count < 3 then
    raise exception 'This application no longer meets the 3 approved task requirement.' using errcode = '42501';
  end if;

  v_role := case when p_status = 'approved' then 'manager' else 'contributor' end;
  v_application := coalesce(v_member->'managerApplication','{}'::jsonb) || jsonb_build_object(
    'status', p_status,
    'reviewedAt', v_now,
    'reviewedBy', v_uid,
    'approvedBy', case when p_status = 'approved' then v_uid else null end,
    'qualifyingTaskCount', v_count
  );

  update public.docs
  set data = data || jsonb_build_object('role', v_role, 'managerApplication', v_application, 'updatedAt', v_now)
  where path = v_path;

  return jsonb_build_object('ok', true, 'status', p_status, 'userId', p_user_id, 'role', v_role);
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_standalone_evidence(
  p_artifact_id text,
  p_status text,
  p_review_note text DEFAULT ''::text,
  p_review_checklist jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_artifact jsonb; v_task jsonb; v_project jsonb;
  v_project_id text; v_task_id text; v_path text;
  v_note text := left(btrim(coalesce(p_review_note, '')), 1600);
  v_checklist jsonb := coalesce(p_review_checklist, '[]'::jsonb);
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then raise exception 'Sign in before reviewing evidence.' using errcode = '42501'; end if;
  if p_status not in ('approved','changes_requested') then raise exception 'Choose a valid evidence review decision.' using errcode = '22023'; end if;
  if p_artifact_id is null or p_artifact_id !~ '^[a-zA-Z0-9_-]{1,160}$' then raise exception 'This evidence record is invalid. Refresh and try again.' using errcode = '22023'; end if;
  v_path := 'standaloneArtifacts/' || p_artifact_id;
  select d.data into v_artifact from public.docs d where d.path = v_path;
  if v_artifact is null then raise exception 'This evidence is no longer available. Refresh and try again.' using errcode = 'P0002'; end if;
  v_project_id := v_artifact->>'projectId';
  v_task_id := v_artifact->>'taskId';
  select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || v_project_id;
  select d.data into v_task from public.docs d where d.path = 'standaloneTasks/' || v_task_id;
  if v_project is null or v_task is null or v_task->>'projectId' is distinct from v_project_id or v_project->>'status' is distinct from 'active' then
    raise exception 'The project or task is no longer active. Reopen the project before reviewing this evidence.' using errcode = '42501';
  end if;
  if not private.can_manage_standalone_project(v_project_id) then raise exception 'Only the project owner or an earned project manager can review evidence.' using errcode = '42501'; end if;
  if v_artifact->>'submittedBy' = v_uid then raise exception 'You cannot review your own evidence. Another project manager must make the decision.' using errcode = '42501'; end if;
  if v_artifact->>'reviewSource' = 'human' or v_artifact->>'status' not in ('submitted','approved','changes_requested') then
    raise exception 'This evidence has already received a human decision. Refresh the evidence register.' using errcode = '42501';
  end if;
  if jsonb_typeof(v_checklist) is distinct from 'array' or jsonb_array_length(v_checklist) > 12 then
    raise exception 'The review checklist is invalid. Refresh the task requirements and try again.' using errcode = '22023';
  end if;
  if p_status = 'approved' then
    if jsonb_array_length(v_checklist) < 1 or exists (
      select 1 from jsonb_array_elements(v_checklist) item
      where item->>'confirmed' is distinct from 'true' or length(btrim(coalesce(item->>'criterion',''))) < 4
    ) then raise exception 'Confirm every task requirement against the actual evidence before approving.' using errcode = '42501'; end if;
  elsif length(v_note) < 4 then
    raise exception 'Explain what the contributor needs to change.' using errcode = '22023';
  end if;
  update public.docs d set data = d.data || jsonb_build_object(
    'status',p_status,'reviewNote',v_note,'reviewChecklist',v_checklist,'reviewedAt',v_now,
    'reviewedBy',v_uid,'reviewedByType','human','reviewSource','human','updatedAt',v_now
  ) where d.path = v_path;
  if not found then raise exception 'The review could not be saved. Refresh the evidence register and try again.' using errcode = 'P0002'; end if;
  return jsonb_build_object('ok',true,'artifactId',p_artifact_id,'status',p_status,'reviewedAt',v_now,'reviewedBy',v_uid);
end;
$function$;


drop trigger if exists docs_guard_standalone_manager_promotion on public.docs;
create trigger docs_guard_standalone_manager_promotion before insert or update on public.docs
for each row when (NEW.path ~ '^standaloneProjectMembers/[^/]+$')
execute function private.guard_standalone_manager_promotion();

drop policy if exists docs_read_standalone_poll_votes on public.docs;
create policy docs_read_standalone_poll_votes on public.docs for select to authenticated
using (path ~ '^standalonePollVotes/[^/]+$' and (select private.can_read_standalone_poll_vote(path,data)));

drop policy if exists docs_insert_standalone_poll_votes on public.docs;
create policy docs_insert_standalone_poll_votes on public.docs for insert to authenticated
with check (path ~ '^standalonePollVotes/[^/]+$' and (select private.can_insert_standalone_poll_vote(path,data)));

drop policy if exists docs_update_standalone_poll_votes on public.docs;
create policy docs_update_standalone_poll_votes on public.docs for update to authenticated
using (path ~ '^standalonePollVotes/[^/]+$' and (select private.can_update_standalone_poll_vote(path,data)))
with check (path ~ '^standalonePollVotes/[^/]+$' and (select private.can_update_standalone_poll_vote(path,data)));

revoke all on function private.standalone_manager_delivery_count(text,text) from public,anon;
revoke all on function private.guard_standalone_manager_promotion() from public,anon,authenticated;
revoke all on function private.valid_standalone_poll_vote(text,jsonb) from public,anon;
revoke all on function private.can_read_standalone_poll_vote(text,jsonb) from public,anon;
revoke all on function private.can_update_standalone_poll_vote(text,jsonb) from public,anon;
revoke all on function private.can_insert_standalone_poll_vote(text,jsonb) from public,anon;
grant execute on function private.standalone_manager_delivery_count(text,text) to authenticated;
grant execute on function private.valid_standalone_poll_vote(text,jsonb) to authenticated;
grant execute on function private.can_read_standalone_poll_vote(text,jsonb) to authenticated;
grant execute on function private.can_update_standalone_poll_vote(text,jsonb) to authenticated;
grant execute on function private.can_insert_standalone_poll_vote(text,jsonb) to authenticated;
revoke all on function public.review_standalone_evidence(text,text,text,jsonb) from public,anon;
revoke all on function public.request_standalone_manager_promotion(text,text) from public,anon;
revoke all on function public.review_standalone_manager_promotion(text,text,text) from public,anon;
grant execute on function public.review_standalone_evidence(text,text,text,jsonb) to authenticated;
grant execute on function public.request_standalone_manager_promotion(text,text) to authenticated;
grant execute on function public.review_standalone_manager_promotion(text,text,text) to authenticated;
notify pgrst,'reload schema';
