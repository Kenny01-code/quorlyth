import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('navigation uses one accessible centre menu trigger and a unique destination panel', async () => {
  const nav = await source('src/components/Nav.tsx')
  assert.match(nav, /className=\{cn\('nav-mobile-current', mobileMenuOpen && 'is-open'\)\}/)
  assert.match(nav, /aria-controls="nav-destination-menu"/)
  assert.match(nav, /aria-expanded=\{mobileMenuOpen\}/)
  assert.match(nav, /aria-haspopup="true"/)
  assert.match(nav, /id="nav-primary-links"/)
  assert.match(nav, /id="nav-destination-menu"/)
  assert.match(nav, /menuTriggerRef\.current\?\.focus\(\)/)
  assert.match(nav, /event\.key === 'ArrowDown'/)
  assert.match(nav, /closeOnOutsidePress/)
  assert.doesNotMatch(nav, /className="nav-mobile-trigger"/)
  assert.equal((nav.match(/id="nav-destination-menu"/g) || []).length, 1)
})

test('desktop shows inline destinations while only smaller screens use the compact menu', async () => {
  const css = await source('src/styles/responsive-navigation-work.css')
  const desktop = css.slice(css.lastIndexOf('/* Desktop navigation: destinations stay visible'))
  assert.match(desktop, /@media\(min-width:901px\)[\s\S]*?#nav \.navwrap\s*\{[\s\S]*?display:flex!important/)
  assert.match(desktop, /#nav \.nav-mobile-current\s*\{display:none!important\}/)
  assert.match(desktop, /\.nav-shell > \.nav-mobile-panel,[\s\S]*?display:none!important/)
  assert.match(desktop, /@media\(max-width:900px\)[\s\S]*?#nav \.navwrap \{display:none!important\}/)
  assert.match(desktop, /#nav \.nav-mobile-current \{display:flex!important\}/)
  assert.match(desktop, /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/)
  assert.match(desktop, /grid-auto-rows:minmax\(62px,auto\)!important/)
  assert.match(desktop, /@media\(max-width:600px\)[\s\S]*?grid-template-columns:minmax\(0,1fr\)!important/)
  assert.match(desktop, /grid-auto-rows:minmax\(48px,auto\)!important/)
  assert.match(desktop, /navPanelPremiumReveal/)
  assert.match(desktop, /@media\(prefers-reduced-motion:reduce\)/)
})

test('QuorlythBot answers use plain text with an icon-only action rail and true source records', async () => {
  const [bot, css, client, server] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-conversation-experience.css'),
    source('src/ai/client.ts'),
    source('server/openai.mjs'),
  ])
  const answerStart = bot.indexOf('<div key={i} className="am ma qbot-assistant-message">')
  assert.ok(answerStart >= 0)
  const answerEnd = bot.indexOf('</div>', answerStart)
  const answer = bot.slice(answerStart, answerStart + 9000)
  assert.doesNotMatch(answer, /qbot-assistant-byline/)
  for (const icon of ['copy','thumb-up','thumb-down','share','book','redo','git-branch']) {
    assert.ok(answer.includes('name="' + icon + '"'), 'Missing answer action ' + icon)
  }
  assert.ok(answer.includes('name={speechIcon}'), 'Missing read-aloud action')
  assert.ok(bot.includes('const speechIcon = activeSpeech'))
  assert.ok(bot.includes(": 'volume'"))
  assert.match(bot, /branchChatFromMessage\(i\)/)
  assert.match(bot, /send\(userMessage\.t, true, retryContext\)/)
  assert.match(bot, /onGrounding: data =>/)
  assert.match(bot, /qbot-live-transcript/)
  assert.match(css, /qbotAnswerReveal/)
  assert.match(css, /qbotTranscriptWave/)
  assert.match(client, /onGrounding\?: \(data: GroundingData\) => void/)
  assert.match(server, /groundingMetadata/)
  assert.match(server, /google_search/)
})
