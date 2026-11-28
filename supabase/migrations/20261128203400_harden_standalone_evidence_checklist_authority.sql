-- Enforce the task's full original checklist server-side before approval.

CREATE OR REPLACE FUNCTION private.standalone_review_criteria(p_task jsonb)
 RETURNS text[]
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v_source text := replace(
    coalesce(
      nullif(btrim(p_task->>'acceptanceCriteria'), ''),
      btrim(coalesce(p_task->>'description','')),
      ''
    ),
    chr(13),
    ''
  );
  v_items text[] := array[]::text[];
  v_raw text;
  v_clean text;
  v_start integer := 1;
  v_i integer := 1;
  v_j integer;
  v_length integer;
begin
  if v_source = '' then return v_items; end if;

  -- Match the client checklist's precedence: explicit lines first, then
  -- semicolon/bullet items, then sentence boundaries before an uppercase/number.
  if position(chr(10) in v_source) > 0 then
    for v_raw in
      select pg_catalog.regexp_split_to_table(v_source, chr(10) || '+')
    loop
      v_clean := btrim(pg_catalog.regexp_replace(v_raw, '^[[:space:]]*(?:[-*•]|[0-9]+[.)])[[:space:]]*', ''));
      v_clean := btrim(pg_catalog.regexp_replace(v_clean, '^(and|also)[[:space:]]+', '', 'i'));
      if length(v_clean) >= 4 and not (v_clean = any(v_items)) then
        v_items := array_append(v_items, v_clean);
      end if;
      if cardinality(v_items) >= 12 then return v_items; end if;
    end loop;
    return v_items;
  end if;

  if position(';' in v_source) > 0 or position('•' in v_source) > 0 then
    for v_raw in
      select pg_catalog.regexp_split_to_table(v_source, '[;•]+')
    loop
      v_clean := btrim(pg_catalog.regexp_replace(v_raw, '^[[:space:]]*(?:[-*•]|[0-9]+[.)])[[:space:]]*', ''));
      v_clean := btrim(pg_catalog.regexp_replace(v_clean, '^(and|also)[[:space:]]+', '', 'i'));
      if length(v_clean) >= 4 and not (v_clean = any(v_items)) then
        v_items := array_append(v_items, v_clean);
      end if;
      if cardinality(v_items) >= 12 then return v_items; end if;
    end loop;
    return v_items;
  end if;

  v_length := length(v_source);
  while v_i <= v_length loop
    if substring(v_source from v_i for 1) in ('.','!','?') then
      v_j := v_i + 1;
      while v_j <= v_length
        and substring(v_source from v_j for 1) ~ '^[[:space:]]$'
      loop
        v_j := v_j + 1;
      end loop;

      if v_j > v_i + 1
         and v_j <= v_length
         and substring(v_source from v_j for 1) ~ '^[A-Z0-9]$' then
        v_raw := substring(v_source from v_start for v_i - v_start + 1);
        v_clean := btrim(pg_catalog.regexp_replace(v_raw, '^[[:space:]]*(?:[-*•]|[0-9]+[.)])[[:space:]]*', ''));
        v_clean := btrim(pg_catalog.regexp_replace(v_clean, '^(and|also)[[:space:]]+', '', 'i'));
        if length(v_clean) >= 4 and not (v_clean = any(v_items)) then
          v_items := array_append(v_items, v_clean);
        end if;
        if cardinality(v_items) >= 12 then return v_items; end if;
        v_start := v_j;
        v_i := v_j;
      end if;
    end if;
    v_i := v_i + 1;
  end loop;

  v_raw := substring(v_source from v_start);
  v_clean := btrim(pg_catalog.regexp_replace(v_raw, '^[[:space:]]*(?:[-*•]|[0-9]+[.)])[[:space:]]*', ''));
  v_clean := btrim(pg_catalog.regexp_replace(v_clean, '^(and|also)[[:space:]]+', '', 'i'));
  if length(v_clean) >= 4 and not (v_clean = any(v_items)) and cardinality(v_items) < 12 then
    v_items := array_append(v_items, v_clean);
  end if;

  return v_items;
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_standalone_evidence(p_artifact_id text, p_status text, p_review_note text DEFAULT ''::text, p_review_checklist jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET row_security TO 'off'
AS $function$
declare
  v_uid text := (select auth.uid())::text;
  v_artifact jsonb;
  v_task jsonb;
  v_project jsonb;
  v_project_id text;
  v_task_id text;
  v_path text;
  v_note text := left(btrim(coalesce(p_review_note, '')), 1600);
  v_checklist jsonb := coalesce(p_review_checklist, '[]'::jsonb);
  v_expected text[];
  v_index integer;
  v_item jsonb;
  v_now bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then
    raise exception 'Sign in before reviewing evidence.' using errcode = '42501';
  end if;
  if p_status not in ('approved','changes_requested') then
    raise exception 'Choose a valid evidence review decision.' using errcode = '22023';
  end if;
  if p_artifact_id is null or p_artifact_id !~ '^[a-zA-Z0-9_-]{1,160}$' then
    raise exception 'This evidence record is invalid. Refresh and try again.' using errcode = '22023';
  end if;

  v_path := 'standaloneArtifacts/' || p_artifact_id;
  select d.data into v_artifact
  from public.docs d
  where d.path = v_path;

  if v_artifact is null then
    raise exception 'This evidence is no longer available. Refresh and try again.' using errcode = 'P0002';
  end if;

  v_project_id := v_artifact->>'projectId';
  v_task_id := v_artifact->>'taskId';
  select d.data into v_project from public.docs d where d.path = 'standaloneProjects/' || v_project_id;
  select d.data into v_task from public.docs d where d.path = 'standaloneTasks/' || v_task_id;

  if v_project is null or v_task is null
     or v_task->>'projectId' is distinct from v_project_id
     or v_project->>'status' is distinct from 'active' then
    raise exception 'The project or task is no longer active. Reopen the project before reviewing this evidence.' using errcode = '42501';
  end if;

  if not private.can_manage_standalone_project(v_project_id) then
    raise exception 'Only the project owner or an earned project manager can review evidence.' using errcode = '42501';
  end if;
  if v_artifact->>'submittedBy' = v_uid then
    raise exception 'You cannot review your own evidence. Another project manager must make the decision.' using errcode = '42501';
  end if;
  if v_artifact->>'reviewSource' = 'human'
     or v_artifact->>'status' not in ('submitted','approved','changes_requested') then
    raise exception 'This evidence has already received a human decision. Refresh the evidence register.' using errcode = '42501';
  end if;
  if jsonb_typeof(v_checklist) is distinct from 'array'
     or jsonb_array_length(v_checklist) > 12 then
    raise exception 'The review checklist is invalid. Refresh the task requirements and try again.' using errcode = '22023';
  end if;

  if p_status = 'approved' then
    v_expected := private.standalone_review_criteria(v_task);
    if cardinality(v_expected) < 1
       or jsonb_array_length(v_checklist) <> cardinality(v_expected) then
      raise exception 'The checklist must include every task requirement before the evidence can be approved.' using errcode = '42501';
    end if;

    for v_index in 1..cardinality(v_expected) loop
      v_item := v_checklist -> (v_index - 1);
      if v_item->>'criterion' is distinct from v_expected[v_index]
         or v_item->>'confirmed' is distinct from 'true' then
        raise exception 'Confirm every original task requirement in order against the actual evidence before approving.' using errcode = '42501';
      end if;
    end loop;
  elsif length(v_note) < 4 then
    raise exception 'Explain what the contributor needs to change.' using errcode = '22023';
  end if;

  update public.docs d
  set data = d.data || jsonb_build_object(
    'status', p_status,
    'reviewNote', v_note,
    'reviewChecklist', v_checklist,
    'reviewedAt', v_now,
    'reviewedBy', v_uid,
    'reviewedByType', 'human',
    'reviewSource', 'human',
    'updatedAt', v_now
  )
  where d.path = v_path;

  if not found then
    raise exception 'The review could not be saved. Refresh the evidence register and try again.' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'ok', true,
    'artifactId', p_artifact_id,
    'status', p_status,
    'reviewedAt', v_now,
    'reviewedBy', v_uid
  );
end;
$function$;

revoke all on function private.standalone_review_criteria(jsonb) from public,anon,authenticated;
revoke all on function public.review_standalone_evidence(text,text,text,jsonb) from public,anon;
grant execute on function public.review_standalone_evidence(text,text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
