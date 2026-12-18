import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('promotion publishing creates a live post and the success screen uses the shared post renderer', async () => {
  const provider = await read('src/data/AppProvider.tsx')
  const promote = await read('src/screens/Promote.tsx')
  const preview = await read('src/components/PromotionPreview.tsx')
  const types = await read('src/lib/types.ts')

  assert.match(provider, /status: 'published', published: true/)
  assert.match(provider, /st\.create\('promotions\//)
  assert.match(provider, /Promise<Promotion \| false>/)
  assert.match(promote, /<PromotionPreview idea=\{idea\} promotion=\{publishedPromotion\} \/>/)
  assert.ok(promote.includes("window.location.origin + '/post/' + encodeURIComponent(publishedPromotion.id)"))
  assert.match(preview, /q-social-post__actions/)
  assert.match(types, /export interface PromotionLike/)
})

test('likes are separate per-post interactions and are loaded live for signed-in and public viewers', async () => {
  const provider = await read('src/data/AppProvider.tsx')
  const migration = await read('supabase/migrations/20261218000000_promoted_social_feed_interactions.sql')
  const preview = await read('src/components/PromotionPreview.tsx')

  assert.match(provider, /promotionLikes: PromotionLike\[\]/)
  assert.match(provider, /'promotions', 'promotionLikes'/)
  assert.match(provider, /togglePromotionLike/)
  assert.match(provider, /promotionLikes\//)
  assert.match(migration, /private\.can_view_promotion/)
  assert.match(migration, /docs_insert_promotion_likes/)
  assert.match(migration, /docs_update_promotion_likes/)
  assert.match(migration, /data->>'userId' = auth\.uid\(\)::text/)
  assert.match(preview, /app\.togglePromotionLike\(promotion\.id\)/)
  assert.doesNotMatch(preview, /a\.vote\(idea\.id\)/)
})

test('post shares preserve the exact promotion and public visitors can open the post', async () => {
  const preview = await read('src/components/PromotionPreview.tsx')
  const page = await read('src/screens/PromotionPostPage.tsx')
  const gate = await read('src/components/Gate.tsx')
  const migration = await read('supabase/migrations/20261218000000_promoted_social_feed_interactions.sql')

  assert.ok(preview.includes("window.location.origin + '/post/' + encodeURIComponent(promotion.id)"))
  assert.match(preview, /navigator\.share/)
  assert.match(preview, /copy\(shareUrl/)
  assert.match(page, /<Gate allowPublic>/)
  assert.match(gate, /!allowPublic/)
  assert.match(migration, /for select to anon, authenticated/)
})

test('saved posts persist in private user state and appear in My space', async () => {
  const preview = await read('src/components/PromotionPreview.tsx')
  const me = await read('src/screens/Me.tsx')
  const userState = await read('src/lib/userState.ts')

  assert.match(preview, /useUserState/)
  assert.match(preview, /savedKey = 'promotion:' \+ promotion\.id/)
  assert.match(preview, /patch\(\{ saved:/)
  assert.match(me, /savedPromotions/)
  assert.match(me, /Saved posts/)
  assert.ok(me.includes("nav('/post/' + encodeURIComponent(post.id))"))
  assert.match(userState, /saved\?: Record<string, boolean>/)
})

test('the post uses rounded responsive surfaces, subtle motion and reduced-motion support', async () => {
  const styles = await read('src/styles/promoted-social-post.css')
  const preview = await read('src/components/PromotionPreview.tsx')

  assert.match(styles, /border-radius: 30px/)
  assert.match(styles, /q-social-post-enter/)
  assert.match(styles, /q-social-heart-pop/)
  assert.match(styles, /@media \(max-width:680px\)/)
  assert.match(styles, /prefers-reduced-motion/)
  assert.match(styles, /:focus-visible/)
  assert.match(preview, /q-social-post__media/)
  assert.match(preview, /q-social-post__comment-form/)
})

test('comments are scoped to the exact promoted post, not the source idea', async () => {
  const provider = await read('src/data/AppProvider.tsx')
  const preview = await read('src/components/PromotionPreview.tsx')
  const migration = await read('supabase/migrations/20261218000000_promoted_social_feed_interactions.sql')

  assert.ok(provider.includes("st.create('promotionComments/' + promotionId + '/' + commentId"))
  assert.ok(provider.includes('export function usePromotionComments('))
  assert.ok(preview.includes('usePromotionComments(promotion.id)'))
  assert.ok(preview.includes('app.addPromotionComment(promotion.id, text)'))
  assert.ok(migration.includes('docs_read_promotion_comments'))
  assert.ok(migration.includes('docs_insert_promotion_comments'))
  assert.ok(migration.includes("cardinality(string_to_array(path, '/')) = 3"))
})

test('share links open a standalone post page without the app navigation shell', async () => {
  const app = await read('src/App.tsx')
  const page = await read('src/screens/PromotionPostPage.tsx')
  const styles = await read('src/styles/promotion-post-page.css')
  const preview = await read('src/components/PromotionPreview.tsx')

  assert.ok(app.includes('<Route path="/post/:id" element={<PromotionPostPage />} />'))
  assert.ok(app.includes("loc.pathname.startsWith('/post/')"))
  assert.ok(page.includes('<Gate allowPublic>'))
  assert.ok(page.includes('<PromotionPreview idea={idea} promotion={promotion} />'))
  assert.ok(preview.includes("window.location.origin + '/post/' + encodeURIComponent(promotion.id)"))
  assert.ok(styles.includes('q-post-page__topbar'))
  assert.ok(styles.includes('@media (max-width:680px)'))
})

test('published post media can be opened by authorized public viewers only', async () => {
  const migration = await read('supabase/migrations/20261218000000_promoted_social_feed_interactions.sql')
  assert.ok(migration.includes('create policy published_promotion_media_read'))
  assert.ok(migration.includes('on storage.objects'))
  assert.ok(migration.includes("bucket_id = 'quorlyth-chat-attachments'"))
  assert.ok(migration.includes('jsonb_array_elements'))
  assert.ok(migration.includes('private.can_view_promotion'))
  assert.ok(migration.includes("where post.path ~ '^promotions/[^/]+$'"))
})
