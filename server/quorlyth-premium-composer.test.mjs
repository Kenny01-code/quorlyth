import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('shared composer exposes a searchable multimodal tool dock', async () => {
  const media = await read('src/components/ChatMedia.tsx')
  const styles = await read('src/styles/composer-experience.css')
  const main = await read('src/main.tsx')

  assert.match(media, /Photos & images/)
  assert.match(media, /Videos/)
  assert.match(media, /Audio files/)
  assert.match(media, /Files & documents/)
  assert.match(media, /Search attachments and tools/)
  assert.match(media, /Record a voice note/)
  assert.match(media, /Voice typing/)
  assert.match(styles, /chat-media-menu__grid/)
  assert.match(styles, /chat-media-menu__search/)
  assert.match(styles, /composer-drop-zone\.is-drop-active/)
  assert.match(main, /composer-experience\.css/)
})

test('shared discussions keep their drop zones while QuorlythBot uses its bespoke composer', async () => {
  const media = await read('src/components/ChatMedia.tsx')
  const bot = await read('src/bot/QuorlythBot.tsx')
  const botComposer = await read('src/bot/QuorlythBotComposer.tsx')
  const messages = await read('src/screens/Messages.tsx')
  const idea = await read('src/screens/IdeaPage.tsx')
  const workspace = await read('src/screens/StandaloneWorkspaces.tsx')

  assert.match(media, /export function ComposerDropZone/)
  assert.match(media, /MAX_FILE_BYTES/)
  assert.match(media, /MAX_FILES/)
  assert.match(media, /onCaptionsChange\?\.\(\[\.\.\.captions/)
  assert.match(bot, /<QuorlythBotComposer/)
  assert.match(botComposer, /MediaRecorder/)
  assert.match(botComposer, /onDrop=\{handleDrop\}/)
  assert.doesNotMatch(bot, /ChatMediaComposer|ComposerDropZone|ChatPendingAttachments/)
  assert.match(messages, /ComposerDropZone/)
  assert.match(idea, /ComposerDropZone/)
  assert.match(workspace, /ComposerDropZone/)
})

test('idea and social publishing use the polished attachment controls', async () => {
  const styles = await read('src/styles/composer-experience.css')
  const promote = await read('src/screens/Promote.tsx')
  const communities = await read('src/screens/Communities.tsx')

  assert.match(styles, /idea-details-composer \.idea-media-attach/)
  assert.match(styles, /q-promo-post-input \.q-promo-post-attach/)
  assert.match(styles, /q-promo-post-input\.is-drop-active/)
  assert.match(promote, /function addPostMedia/)
  assert.match(promote, /addPostMedia\(event\.dataTransfer\.files\)/)
  assert.match(communities, /onDrop=\{event => \{ event\.preventDefault\(\); addIdeaMedia\(event\.dataTransfer\.files\) \}\}/)
})
