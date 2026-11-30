import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('QuorlythBot sidebar toggle sits beside Close at the far-right of the header', async () => {
  const [bot, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-premium-chat.css'),
  ])
  const headerStart = bot.indexOf('<header className="bh"')
  const header = bot.slice(headerStart, bot.indexOf('</header>', headerStart))
  const title = header.indexOf('className="bht"')
  const actions = header.indexOf('className="bha"')
  const menu = header.indexOf('sidebarToggleRef')
  const close = header.indexOf("aria-label={fullPage ? 'Return to Quorlyth' : 'Close'}")
  assert.ok(title >= 0 && actions > title && menu > actions && close > menu)
  assert.match(styles, /\.bha \{[^}]*justify-content:flex-end!important[^}]*margin-left:auto!important/)
  assert.match(styles, /\.bha > \.bib/)
})

test('QuorlythBot greeting is generic and never speaks or displays the signed-in name', async () => {
  const [bot, greeting] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/greetings.ts'),
  ])
  assert.match(bot, /<h3>Hello\.<\/h3>/)
  assert.doesNotMatch(bot, /greetingName|greetingTime|currentHour/)
  assert.doesNotMatch(bot, /name: a\.me\?\.name/)
  assert.match(greeting, /text: 'Hello\.'/)
  assert.doesNotMatch(greeting, /name\?: string|Hey \$\{name\}|Good morning|Good afternoon|Good evening/)
})

test('Bot Projects, Skills and other operating views use ivory cards and dark writeups', async () => {
  const [views, bot, styles] = await Promise.all([
    source('src/bot/views.tsx'),
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-ivory-contract.css'),
  ])
  assert.match(views, /className="bsk qbot-skill-card"/)
  assert.match(views, /className="glass pad qbot-project-card"/)
  assert.match(views, /className="glass pad qbot-project-form"/)
  assert.match(bot, /bot-ivory-contract\.css/)
  assert.match(styles, /\.qbot-skill-card/)
  assert.match(styles, /\.qbot-project-card/)
  assert.match(styles, /\.qbot-os-panel/)
  assert.match(styles, /#FFFCF6/)
  assert.match(styles, /#171310/)
  assert.match(styles, /#A94723/)
})

test('Standalone project workspaces use ivory cards and readable black form controls', async () => {
  const [screen, styles] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/styles/standalone-workspace-ivory.css'),
  ])
  assert.match(screen, /standalone-workspace-ivory\.css/)
  assert.match(styles, /\.sw-create/)
  assert.match(styles, /\.sw-task-execution__card/)
  assert.match(styles, /\.sw-artifact/)
  assert.match(styles, /background:#FFFCF6!important/)
  assert.match(styles, /color:#171310!important/)
  assert.match(styles, /color:#A94723!important/)
})
