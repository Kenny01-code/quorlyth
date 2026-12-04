begin;

-- Idea authors may remove their own ideas; community owners retain moderation
-- authority. This remains narrower than community-manager permissions.
create or replace function private.can_delete_idea_as_author_or_owner(p_idea_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = 'off'
as $function$
  select
    p_idea_id is not null
    and (select auth.uid()) is not null
    and exists (
      select 1
      from public.docs idea
      left join public.docs community
        on community.path = 'communities/' || (idea.data->>'cid')
      where idea.path = 'ideas/' || p_idea_id
        and (
          idea.data->>'authorId' = (select auth.uid())::text
          or coalesce(
            nullif(community.data->>'ownerId', ''),
            community.data->>'createdBy'
          ) = (select auth.uid())::text
        )
    );
$function$;

revoke all on function private.can_delete_idea_as_author_or_owner(text) from public, anon, authenticated;
grant execute on function private.can_delete_idea_as_author_or_owner(text) to authenticated;

drop policy if exists docs_delete_idea_owner_only on public.docs;
drop policy if exists docs_delete_idea_author_or_owner on public.docs;
create policy docs_delete_idea_author_or_owner
on public.docs
as restrictive
for delete
to authenticated
using (
  path !~ '^ideas/[^/]+$'
  or private.can_delete_idea_as_author_or_owner(split_part(path, '/', 2))
);

-- Discussion attachments reuse the existing private chat bucket. The first
-- path segment is the idea ID, the second is the uploader, and the third is
-- the stored object name. Access is always checked against the idea's community.
drop policy if exists quorlyth_chat_idea_discussion_insert on storage.objects;
create policy quorlyth_chat_idea_discussion_insert
on storage.objects for insert to authenticated
with check (
  bucket_id = 'quorlyth-chat-attachments'
  and cardinality(storage.foldername(name)) = 3
  and (storage.foldername(name))[2] = (select auth.uid())::text
  and exists (
    select 1
    from public.docs idea
    where idea.path = 'ideas/' || (storage.foldername(name))[1]
      and (select private.can_post_to_community(idea.data->>'cid'))
  )
);

drop policy if exists quorlyth_chat_idea_discussion_read on storage.objects;
create policy quorlyth_chat_idea_discussion_read
on storage.objects for select to authenticated
using (
  bucket_id = 'quorlyth-chat-attachments'
  and cardinality(storage.foldername(name)) = 3
  and exists (
    select 1
    from public.docs idea
    where idea.path = 'ideas/' || (storage.foldername(name))[1]
      and (select private.can_view_community(idea.data->>'cid'))
  )
);

drop policy if exists quorlyth_chat_idea_discussion_delete on storage.objects;
create policy quorlyth_chat_idea_discussion_delete
on storage.objects for delete to authenticated
using (
  bucket_id = 'quorlyth-chat-attachments'
  and cardinality(storage.foldername(name)) = 3
  and (
    (storage.foldername(name))[2] = (select auth.uid())::text
    or exists (
      select 1
      from public.docs idea
      where idea.path = 'ideas/' || (storage.foldername(name))[1]
        and (select private.can_manage_community(idea.data->>'cid'))
    )
  )
);

commit;
