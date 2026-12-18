-- Publish a promoted post into the community feed and allow post-scoped engagement.
-- The source idea's community visibility remains the authority for who can read the post.
begin;

create or replace function private.can_view_promotion(p_promotion_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
set row_security = off
as $fn$
declare
  post jsonb;
  source_idea_id text;
  source_community_id text;
begin
  if coalesce(p_promotion_id, '') = '' then return false; end if;

  select d.data into post
  from public.docs d
  where d.path = 'promotions/' || p_promotion_id;

  if post is null
    or post->>'status' <> 'published'
    or post->>'published' <> 'true'
  then
    return false;
  end if;

  source_idea_id := coalesce(post->>'ideaId', '');
  if source_idea_id = '' then return false; end if;

  source_community_id := private.idea_community_id(source_idea_id);
  return coalesce(private.can_view_community(source_community_id), false)
    or private.is_idea_author(source_idea_id);
end;
$fn$;

revoke all on function private.can_view_promotion(text) from public;
grant execute on function private.can_view_promotion(text) to anon, authenticated;

create policy docs_read_published_promotions
on public.docs
for select to anon, authenticated
using (
  path ~ '^promotions/[^/]+$'
  and private.can_view_promotion(split_part(path, '/', 2))
);

create policy docs_insert_published_promotions
on public.docs
for insert to authenticated
with check (
  path ~ '^promotions/[^/]+$'
  and data->>'by' = auth.uid()::text
  and data->>'status' = 'published'
  and data->>'published' = 'true'
  and private.can_manage_community(private.idea_community_id(data->>'ideaId'))
  and (
    exists (
      select 1 from public.docs review
      where review.path = 'reviews/' || (data->>'ideaId')
        and review.data->>'status' in ('selected', 'promoted')
    )
    or exists (
      select 1 from public.docs outcome
      where outcome.path = 'ideaOutcomes/' || (data->>'ideaId')
        and outcome.data->>'status' in ('selected', 'promoted')
    )
  )
);

-- Likes are separate from idea backing/votes; one deterministic record per member/post.
create policy docs_read_promotion_likes
on public.docs
for select to anon, authenticated
using (
  path like 'promotionLikes/%'
  and cardinality(string_to_array(path, '/')) = 2$'
  and private.can_view_promotion(data->>'promotionId')
);

create policy docs_insert_promotion_likes
on public.docs
for insert to authenticated
with check (
  path like 'promotionLikes/%'
  and cardinality(string_to_array(path, '/')) = 2$'
  and path = 'promotionLikes/' || (data->>'promotionId') || '__' || auth.uid()::text
  and data->>'userId' = auth.uid()::text
  and jsonb_typeof(data->'liked') = 'boolean'
  and private.can_view_promotion(data->>'promotionId')
);

create policy docs_update_promotion_likes
on public.docs
for update to authenticated
using (
  path like 'promotionLikes/%'
  and cardinality(string_to_array(path, '/')) = 2

  and path = 'promotionLikes/' || (data->>'promotionId') || '__' || auth.uid()::text
  and data->>'userId' = auth.uid()::text
  and private.can_view_promotion(data->>'promotionId')
)
with check (
  path = 'promotionLikes/' || (data->>'promotionId') || '__' || auth.uid()::text
  and data->>'userId' = auth.uid()::text
  and jsonb_typeof(data->'liked') = 'boolean'
  and private.can_view_promotion(data->>'promotionId')
);

-- Comments belong to a specific post, not to every promotion of the same idea.
create policy docs_read_promotion_comments
on public.docs
for select to anon, authenticated
using (
  path like 'promotionComments/%'
  and cardinality(string_to_array(path, '/')) = 3

  and private.can_view_promotion(split_part(path, '/', 2))
);

create policy docs_insert_promotion_comments
on public.docs
for insert to authenticated
with check (
  path like 'promotionComments/%'
  and cardinality(string_to_array(path, '/')) = 3

  and split_part(path, '/', 2) = data->>'promotionId'
  and data->>'authorId' = auth.uid()::text
  and length(btrim(coalesce(data->>'text', ''))) between 1 and 2000
  and private.can_view_promotion(data->>'promotionId')
);


-- Publicly shared post attachments stay in the private chat bucket. Permit a
-- signed URL only when the exact object path is referenced by a published post
-- the current viewer is allowed to read. This does not expose unrelated chat files.
create policy published_promotion_media_read
on storage.objects
for select
to anon, authenticated
using (
  bucket_id = 'quorlyth-chat-attachments'
  and exists (
    select 1
    from public.docs post
    where post.path ~ '^promotions/[^/]+$'
      and private.can_view_promotion(split_part(post.path, '/', 2))
      and exists (
        select 1
        from jsonb_array_elements(
          case
            when jsonb_typeof(post.data->'attachments') = 'array' then post.data->'attachments'
            else '[]'::jsonb
          end
        ) as attachment
        where attachment->>'path' = storage.objects.name
      )
  )
);

commit;
