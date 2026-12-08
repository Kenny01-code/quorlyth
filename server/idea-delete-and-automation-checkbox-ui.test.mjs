import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('idea deletion is limited to its creator or the actual owner of the linked community', async () => {
  const [provider, ideaPage, bot, migration] = await Promise.all([
    read('src/data/AppProvider.tsx'),
    read('src/screens/IdeaPage.tsx'),
    read('src/bot/QuorlythBot.tsx'),
    read('supabase/migrations/20261205090000_idea_author_moderation_and_discussion_media.sql'),
  ])

  assert.match(provider, /idea\.authorId !== me\.id && !ownsCommunity\(idea\.cid\)/)
  assert.match(ideaPage, /const canDeleteIdea = idea\.authorId === a\.me\?\.id \|\| a\.ownsCommunity\(idea\.cid\)/)
  assert.match(bot, /idea\.authorId === a\.me\.id \|\| a\.ownsCommunity\(idea\.cid\)/)
  assert.match(bot, /idea\.authorId !== a\.me\?\.id && !a\.ownsCommunity\(idea\.cid\)/)
  assert.match(migration, /create policy docs_delete_idea_author_or_owner[\s\S]*?as restrictive[\s\S]*?for delete\s+to authenticated/i)
  assert.match(migration, /private\.can_delete_idea_as_author_or_owner\(split_part/)
  assert.match(migration, /quorlyth_chat_idea_discussion_insert/)
  assert.match(migration, /quorlyth_chat_idea_discussion_read/)
  assert.match(migration, /quorlyth_chat_idea_discussion_delete/)
  assert.match(migration, /coalesce\([\s\S]*?nullif\(community\.data->>'ownerId', ''\)[\s\S]*?community\.data->>'createdBy'/)
  assert.doesNotMatch(migration, /private\.is_platform_admin/)
  assert.match(provider, /if \(c\.createdBy\) return c\.createdBy === me\.id[\s\S]*?return false/)
})

test('guided automation creation has a compact live preview and an orange build action', async () => {
  const [screen, builder, styles] = await Promise.all([
    read('src/screens/Automations.tsx'),
    read('src/components/AutomationGuidedBuilder.tsx'),
    read('src/styles/automation-guided-builder.css'),
  ])

  assert.match(screen, /Create automation/)
  assert.match(screen, /Build with QuorlythBot/)
  assert.match(screen, /guidedBuilderOpen/)
  assert.match(builder, /LIVE WORKFLOW PREVIEW/)
  assert.match(builder, /DRAFT · NOT RUNNING/)
  assert.match(builder, /Nothing is sent yet/)
  assert.match(styles, /\.wa-guided-build[\s\S]*?background:linear-gradient/)
  assert.match(styles, /\.wa-guided-action-choice\.is-selected/)
})
