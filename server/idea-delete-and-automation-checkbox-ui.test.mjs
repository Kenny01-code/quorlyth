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

test('automation field selection uses the orange, centred checkmark treatment', async () => {
  const css = await read('src/styles/automation-ai.css')
  const screen = await read('src/screens/Automations.tsx')

  assert.match(screen, /Fields Quorlyth may change/)
  assert.match(screen, /Uncheck anything you want preserved when editing an existing workflow/)
  assert.match(css, /\.wa-ai-field-choices input:checked\s*\{[^}]*background:\s*#e87949/i)
  assert.match(css, /\.wa-ai-field-choices input:checked::after\s*\{[^}]*margin:\s*2px auto 0/)
  assert.match(css, /\.wa-ai-field-choices input:focus-visible/)
})
