import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('QuorlythBot uses one compact chat surface and mounts its copper Three.js orb for Live Talk', async () => {
  const [bot, chat] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-premium-chat.css'),
  ])

  assert.ok(bot.includes("view === 'chat' && 'qbot-chat-surface'"))
  assert.doesNotMatch(bot, /qbot-voice-orb-under-composer/)
  assert.match(bot, /import \\{ Orb, preloadOrbRenderer \\} from '\\.\\/Orb'/)
  assert.match(bot, /live && <div className=\{cn\('qbot-live-orb-stage'/)
  assert.match(bot, /<Orb ref=\{robot\} theme="burnished" active defer=\{false\} calm=\{false\} drag=\{false\} \/>/)
  assert.ok(bot.includes("className={cn('ast-in', 'qbot-reference-composer', 'qbot-reference-composer-home')}"))
  assert.ok(bot.includes("theme = 'burnished'") || bot.includes("const theme = 'burnished'"))
  assert.ok(bot.includes("import '../styles/bot-premium-chat.css'"))
  assert.doesNotMatch(bot, /import ['"].*bot-(?:liquid-glass|obsidian-glass|redesign)\.css['"]/)

  assert.ok(chat.includes('.qbot-conversation.qbot-chat-surface'))
  assert.ok(chat.includes('.ast-in.qbot-reference-composer-home'))
  assert.ok(chat.includes('grid-template-rows: minmax(48px,auto)'))
  assert.match(chat, /\.qbot-voice-orb-under-composer \{display:none!important\}/)
  assert.match(chat, /transcript scrolls, composer stays at the bottom/)
  assert.ok(chat.includes('background: #080808 !important'))
  assert.ok(chat.includes('--qbot-orange: #d97736'))
  assert.ok(!chat.includes('qbot-composer-toolbar'))
  assert.ok(!chat.includes('qbot-reference-tabs'))
  assert.ok(!chat.includes('qbot-network-indicator'))
  assert.ok(!chat.includes('qbot-share-pill'))
})

test('the active Bot style stack has one chat skin and dedicated layout styles without competing redesign imports', async () => {
  const [bot, base, room, operatingSystem, chat] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot.css'),
    source('src/styles/bot-room-theme.css'),
    source('src/styles/bot-operating-system.css'),
    source('src/styles/bot-premium-chat.css'),
  ])

  for (const stylesheet of [
    "import '../styles/bot.css'",
    "import '../styles/bot-room-theme.css'",
    "import '../styles/bot-operating-system.css'",
    "import '../styles/bot-premium-chat.css'",
  ]) assert.ok(bot.includes(stylesheet))

  for (const retired of ['bot-liquid-glass.css', 'bot-obsidian-glass.css', 'bot-redesign.css']) {
    assert.ok(!bot.includes(retired), `The retired competing skin ${retired} must not be loaded.`)
  }

  assert.ok(base.includes('#bot'))
  assert.ok(room.includes('.astp.bot'))
  assert.ok(operatingSystem.includes('qbot-reference-layout'))
  assert.ok(chat.includes('qbot-chat-surface'))
  assert.ok(chat.includes('qbot-voice-orb-under-composer'))
})
