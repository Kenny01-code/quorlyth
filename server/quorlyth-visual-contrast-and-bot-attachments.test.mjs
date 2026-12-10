import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('Community Projects retains the shared Work theme instead of a page-wide white override', async () => {
  const screen = await source('src/screens/Projects.tsx')
  assert.ok(screen.includes("import '../styles/standalone-workspaces.css'"))
  assert.ok(!screen.includes('projects-light-theme.css'))
  assert.ok(!screen.includes('className="projects-page"'))
})

test('My Projects summary stays white while project cards keep the ivory treatment', async () => {
  const [work, list, styles] = await Promise.all([
    source('src/screens/Work.tsx'),
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/styles/my-projects-cards.css'),
  ])
  assert.ok(work.includes("import '../styles/my-projects-cards.css'"))
  assert.ok(list.includes('className="sw-list-heading"'))
  assert.ok(styles.includes('color:#FFFFFF!important'))
  assert.ok(styles.includes('background:linear-gradient(145deg,#FFFFFF,#FBF7F1)!important'))
  assert.ok(styles.includes('color:#171310!important'))
})

test('Community milestone outcomes use ivory surfaces, black writeups and orange timeline icons', async () => {
  const [styles, main] = await Promise.all([
    source('src/styles/workspace-ivory-contract.css'),
    source('src/main.tsx'),
  ])
  assert.ok(main.includes("import './styles/workspace-ivory-contract.css'"))
  assert.ok(styles.includes('background:linear-gradient(145deg,#FFFCF6 0%,#F1E8DB 100%)!important'))
  assert.ok(styles.includes('color:#080807!important'))
  assert.ok(styles.includes('color:#A94723!important'))
  assert.ok(styles.includes('.ql-status-chip.status-in_progress'))
  assert.ok(styles.includes('.ql-milestone-marker>span'))
})

test('QuorlythBot plus opens real attachments and preserves attachment metadata', async () => {
  const [bot, media, types, backend, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/components/ChatMedia.tsx'),
    source('src/lib/types.ts'),
    source('src/backend.ts'),
    source('src/styles/bot-premium-chat.css'),
  ])
  assert.ok(bot.includes('aria-label="Add an attachment"') || media.includes('aria-label="Add an attachment"'))
  assert.ok(bot.includes('qbot-composer-plus'))
  assert.ok(bot.includes('ChatPendingAttachments'))
  assert.ok(!bot.includes('ChatMediaComposer'))
  assert.ok(media.includes("onClick={() => { setMenuQuery(''); setMenuOpen(open => !open) }}"))
  assert.ok(bot.includes('chatBackend.uploadChatFile(messageChatId!, file)'))
  assert.ok(bot.includes('uploadedAt: Date.now()'))
  assert.ok(bot.includes('ChatMessageAttachments attachments={m.attachments}'))
  assert.ok(types.includes("kind?: 'file' | 'voice'"))
  assert.ok(types.includes('attachments?: ChatAttachment[]'))
  assert.ok(backend.includes('async uploadChatFile(contextId, file)'))
  assert.ok(backend.includes('async getChatFileUrl(path)'))
  assert.ok(media.includes('VoiceAudioPlayer'))
  assert.ok(media.includes('MediaRecorder'))
  assert.ok(styles.includes('.chat-media-symbol.chat-media-add'))
  assert.ok(styles.includes('.chat-media-recording-panel'))
})

test('QuorlythBot keeps voice and mic icons distinct and removes the extra transcript layer', async () => {
  const [bot, media, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/components/ChatMedia.tsx'),
    source('src/styles/bot-premium-chat.css'),
  ])
  assert.ok(bot.includes('qbot-compose-live'))
  assert.ok(bot.includes('<Icon name="voice" size={16} />'))
  assert.ok(bot.includes('qbot-compose-mic'))
  assert.ok(bot.includes('onClick={dictate}'))
  assert.ok(!bot.includes('ComposerDropZone'))
  assert.ok(media.includes('<Icon name="mic" size={17} />'))
  assert.ok(media.includes('Pause'))
  assert.ok(media.includes('Resume'))
  assert.ok(media.includes('Discard'))
  assert.ok(media.includes('VoiceAudioPlayer'))
  assert.ok(bot.includes('recordingNote'))
  assert.ok(!bot.includes('className="qbot-activity-feed"'))
  assert.ok(styles.includes('.qbot-conversation.qbot-chat-surface > .ast-log'))
  assert.ok(styles.includes('qbot-assistant-byline'))
  assert.ok(styles.includes('.chat-media-mic'))
})

test('community explorer keeps its animated companions while individual covers stay character-free', async () => {
  const [screen, styles, character] = await Promise.all([
    source('src/screens/Communities.tsx'),
    source('src/styles/community-companions.css'),
    source('public/creator-companion-03.svg'),
  ])
  assert.equal(screen.split('creator-companion-03.svg').length - 1, 1)
  assert.ok(!screen.includes('ccv-space-cover__companions'))
  assert.ok(screen.includes('community-explorer__crew'))
  assert.ok(styles.includes('img:nth-child(3)'))
  assert.ok(styles.includes('prefers-reduced-motion: reduce'))
  assert.ok(character.startsWith('<svg') && character.endsWith('</svg>'))
})

test('shared sitewide contrast contract loads after the base style system', async () => {
  const [main, styles] = await Promise.all([
    source('src/main.tsx'),
    source('src/styles/sitewide-contrast-contract.css'),
  ])
  assert.ok(main.includes("import './styles/mobile-experience.css'\nimport './styles/sitewide-contrast-contract.css'"))
  assert.ok(styles.includes('.sw-task-execution'))
  assert.ok(styles.includes('.ql-milestone-card__body'))
  assert.ok(styles.includes(':focus-visible'))
})
