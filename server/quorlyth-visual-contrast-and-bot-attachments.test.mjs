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

test('QuorlythBot attachment studio supports media selection and keeps attachment metadata', async () => {
  const [bot, composer, types, backend, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/lib/types.ts'),
    source('src/backend.ts'),
    source('src/styles/qbot-composer-experience.css'),
  ])
  assert.ok(bot.includes('<QuorlythBotComposer'))
  assert.ok(composer.includes('aria-label="Open attachment studio"'))
  assert.ok(composer.includes('qbot-composer-action-grid'))
  assert.ok(composer.includes('accept="image/*,video/*"'))
  assert.ok(composer.includes('accept="audio/*'))
  assert.ok(composer.includes('Files & documents'))
  assert.ok(composer.includes('URL.createObjectURL(file)'))
  assert.ok(composer.includes('onFilesChange([...files, voiceFile])'))
  assert.ok(bot.includes('chatBackend.uploadChatFile(messageChatId!, file)'))
  assert.ok(bot.includes('kind: \'voice\' as const'))
  assert.ok(bot.includes('durationMs: voiceDurationMs'))
  assert.ok(bot.includes('ChatMessageAttachments attachments={m.attachments}'))
  assert.ok(types.includes("kind?: 'file' | 'voice'"))
  assert.ok(types.includes('attachments?: ChatAttachment[]'))
  assert.ok(backend.includes('async uploadChatFile(contextId, file)'))
  assert.ok(backend.includes('async getChatFileUrl(path)'))
  assert.ok(styles.includes('.qbot-composer-file-card'))
  assert.ok(styles.includes('.qbot-composer-action'))
})

test('QuorlythBot voice message, voice typing and Live Talk remain clearly distinct', async () => {
  const [bot, composer, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/styles/qbot-composer-experience.css'),
  ])
  assert.ok(bot.includes('<QuorlythBotComposer'))
  assert.ok(bot.includes('qbot-live-session-meta'))
  assert.ok(composer.includes('Record a voice message'))
  assert.ok(composer.includes('Voice typing'))
  assert.ok(composer.includes('MediaRecorder'))
  assert.ok(composer.includes('Pause'))
  assert.ok(composer.includes('Resume'))
  assert.ok(composer.includes('Discard'))
  assert.ok(composer.includes('Finish & attach'))
  assert.ok(composer.includes('onVoiceTyping()'))
  assert.ok(composer.includes('onStopLive : onStartLive'))
  assert.ok(styles.includes('.qbot-composer-recorder'))
  assert.ok(styles.includes('.qbot-composer-waveform'))
  assert.ok(!bot.includes('ChatMediaComposer'))
  assert.ok(!bot.includes('ComposerDropZone'))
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
