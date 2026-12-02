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

test('destination menu keeps a compact top bar and a premium separated two-column panel', async () => {
  const css = await source('src/styles/responsive-navigation-work.css')
  const compactNav = css.slice(css.lastIndexOf('/* Keep the top navigation at the earlier compact scale.'))
  assert.ok(compactNav.includes('width:min(1180px,calc(100% - 32px))!important'))
  assert.ok(compactNav.includes('min-height:58px!important'))
  assert.ok(compactNav.includes('min-height:46px!important'))
  assert.ok(compactNav.includes('width:40px!important'))
  assert.match(css, /\.nav-shell > \.nav-mobile-panel:not\(\[hidden\]\)\s*\{[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/)
  assert.match(css, /gap:9px!important/)
  assert.match(css, /grid-auto-rows:minmax\(82px,auto\)!important/)
  assert.match(css, /linear-gradient\(105deg,#FBF5EA 0%,#F4EBDD 100%\)/)
  assert.match(css, /\.nav-mobile-item\.on > svg\s*\{color:#171412!important\}/)
  assert.match(compactNav, /@media\(max-width:600px\)[\s\S]*?min-height:48px!important/)
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/)
  assert.match(css, /navPanelPremiumReveal/)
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
