import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('QuorlythBot uses one compact black-white-burnt-orange conversation surface', async () => {
  const [bot, chat, themes] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-premium-chat.css'),
    source('src/bot/robot-themes.ts'),
  ])

  assert.ok(bot.includes("const theme = 'burnished'"))
  assert.doesNotMatch(bot, /voiceOrbVisible|qbot-voice-orb-under-composer/)
  assert.ok(bot.includes("import { Orb, preloadOrbRenderer } from './Orb'"))
  assert.ok(!bot.includes("import '../styles/bot-obsidian-glass.css'"))
  assert.ok(!bot.includes("import '../styles/bot-liquid-glass.css'"))
  assert.ok(!bot.includes("import '../styles/bot-redesign.css'"))
  assert.doesNotMatch(bot, /qbot-reference-tabs|qbot-network-indicator|qbot-share-pill/)

  assert.ok(chat.includes('--qbot-bg: #070707'))
  assert.ok(chat.includes('--qbot-ink: #f7f7f7'))
  assert.ok(chat.includes('--qbot-orange: #d97736'))
  assert.ok(chat.includes('transcript scrolls, composer stays at the bottom'))
  assert.match(chat, /\.qbot-voice-orb-under-composer \{display:none!important\}/)
  assert.ok(!chat.includes('qbot-reference-tabs'))
  assert.ok(!chat.includes('qbot-network-indicator'))
  assert.ok(!chat.includes('qbot-share-pill'))
  assert.ok(themes.includes("n: 'Burnished Ember'"))
})

test('the existing Three.js orb is a warm copper liquid-glass sphere with no orbit rings', async () => {
  const [orb, component, themes] = await Promise.all([
    source('src/bot/orb3d.ts'),
    source('src/bot/Orb.tsx'),
    source('src/bot/robot-themes.ts'),
  ])

  assert.match(orb, /new SphereGeometry\(1, geometryWidthSegments, geometryHeightSegments\)/)
  assert.match(orb, /const geometryWidthSegments = lowPowerDevice \? 112 : 176/)
  assert.match(orb, /camera.position.set\(0, 0, 3\.72\)/)
  assert.match(orb, /roughness: 0\.042/)
  assert.match(orb, /clearcoatRoughness: 0\.022/)
  assert.match(orb, /edgeSoftbox/)
  assert.match(orb, /uniform vec3 uPearl/)
  assert.match(orb, /uniform vec3 uAmber/)
  assert.match(orb, /uniform vec3 uIce/)
  assert.match(orb, /warmMask = smoothstep/)
  assert.match(orb, /Copper and ember currents/)
  assert.match(orb, /mode === 'listening'/)
  assert.match(orb, /mode === 'speaking'/)
  assert.match(orb, /const response = 1 - Math\.exp\(-dt \* 7\.2\)/)
  for (const legacy of ['TorusGeometry', 'ringHot', 'ringTerracotta', 'ringBone', 'makeOrbitPoints', 'PointsMaterial']) {
    assert.doesNotMatch(orb, new RegExp(legacy))
  }

  assert.match(component, /theme = 'burnished'/)
  assert.match(component, /pendingApiCallsRef/)
  assert.match(component, /onReadyRef\.current\?\.\(\)/)
  assert.match(component, /qbot-orb-fallback/)
  assert.doesNotMatch(component, /Load the orb|ast-ld/)
  assert.ok(themes.includes("n: 'Copper Pearl'"))
  assert.ok(!themes.includes('#285BD8'))
  assert.ok(!themes.includes('#91B7FF'))
})

test('voice UI keeps the chat composer mounted and renders only the orb during Live Talk', async () => {
  const [bot, composer, views, config] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/bot/views.tsx'),
    source('src/bot/config.ts'),
  ])

  assert.match(composer, /aria-label=\{liveActive \? 'End Live Talk' : 'Start Live Talk'\}/)
  assert.match(bot, /user: event\.text/)
  assert.match(bot, /bot: event\.text/)
  assert.match(bot, /live && <div className=\{cn\('qbot-live-orb-stage'/)
  assert.match(bot, /<div className="qbot-live-orb-visual"><Orb/)
  assert.match(bot, /qbot-live-session-meta/)
  assert.match(composer, /onStopLive : onStartLive/)
  assert.doesNotMatch(bot, /live\?\.user|live\?\.bot|qbot-live-log|qbot-live-user|qbot-live-bot|qbot-live-orb-copy/)
  assert.match(views, /Orb finish/)
  assert.match(views, /Burnished copper glass with a warm pearl highlight/)
  assert.match(views, /Chips label="Orb scale"/)
  assert.doesNotMatch(views, /Robot finish|Robot size|Hidden/)
  assert.match(config, /theme: 'pearl'/)
})

test('the New chat sidebar action uses compact monochrome styling with orange interaction accents', async () => {
  const [bot, operatingSystem] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-operating-system.css'),
  ])

  assert.match(bot, /qbot-sidebar-primary-action/)
  assert.match(bot, /qbot-sidebar-primary-icon/)
  assert.doesNotMatch(bot, /Start a fresh conversation|qbot-sidebar-primary-arrow/)
  assert.match(operatingSystem, /\.qbot-sidebar-primary-action/)
  assert.match(operatingSystem, /qbot-sidebar-primary-action :is\(b,span,svg\)/)
  assert.match(operatingSystem, /background: #202020 !important/)
  assert.match(operatingSystem, /color: #f1efea !important/)
  assert.doesNotMatch(operatingSystem, /#8450eb|#73e8ff|#285BD8|#91B7FF/)
})

test('the chat mounts the Three.js orb only during Live Talk and keeps the composer docked', async () => {
  const [bot, composer, chat] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/styles/bot-premium-chat.css'),
  ])
  assert.doesNotMatch(bot, /voiceOrbVisible|qbot-voice-orb-under-composer/)
  assert.match(bot, /live && <div className=\{cn\('qbot-live-orb-stage'/)
  assert.match(bot, /<Orb ref=\{robot\} theme="burnished" active defer=\{false\} calm=\{false\} drag=\{false\} \/>/)
  assert.match(bot, /qbot-live-session-meta/)
  assert.match(bot, /<QuorlythBotComposer/)
  assert.match(composer, /qbot-composer-live/)
  assert.match(composer, /aria-label=\{liveActive \? 'End Live Talk' : 'Start Live Talk'\}/)
  assert.match(chat, /transcript scrolls, composer stays at the bottom/)
  assert.match(chat, /flex:0 0 auto!important/)
  assert.match(chat, /overflow-y:auto!important/)
})

test('QuorlythBot writeups, code, tables and inline icons use monochrome glass styling', async () => {
  const glass = await source('src/styles/bot-obsidian-glass.css')

  assert.match(glass, /\.qbot-conversation \.am\.ma a/)
  assert.match(glass, /\.qbot-conversation \.am\.ma pre/)
  assert.match(glass, /\.qbot-conversation \.am\.ma table/)
  assert.match(glass, /\.qbot-conversation \.am\.ma :is\(svg,\.ic,\.quorlyth-glyph\)/)
  assert.match(glass, /background:linear-gradient\(145deg,rgba\(255,255,255,.055\),rgba\(255,255,255,.018\)\),#050506/)
})


test('voice studio exposes its playback lifecycle without mounting a chat orb', async () => {
  const [bot, views] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/views.tsx'),
  ])

  assert.doesNotMatch(bot, /onVoicePlaybackChange=|voiceStudioSpeaking/)
  assert.match(views, /onVoicePlaybackChange\?: \(speaking: boolean\) => void/)
  assert.match(views, /p\.onVoicePlaybackChange\?\.\(true\)/)
  assert.match(views, /p\.onVoicePlaybackChange\?\.\(false\)/)
  assert.match(views, /Voice preview finished\./)
})

test('the compact ChatGPT-style Bot keeps Work in the sidebar without a top switch', async () => {
  const [bot, composer, operatingSystem, premium, composerCss] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/styles/bot-operating-system.css'),
    source('src/styles/bot-premium-chat.css'),
    source('src/styles/qbot-composer-experience.css'),
  ])

  assert.ok(bot.includes("fullPage && 'qbot-reference-layout'"))
  assert.ok(bot.includes("fullPage && view === 'chat' && !msgs.length && 'qbot-empty-chat'"))
  assert.ok(bot.includes("fullPage && view === 'chat' && !!msgs.length && 'qbot-has-messages'"))
  assert.ok(bot.includes('<QuorlythBotComposer'))
  assert.ok(composer.includes('qbot-composer-experience'))
  assert.ok(composer.includes('qbot-composer-live'))
  assert.ok(bot.includes("['work', 'briefcase-business', 'Work']"))
  assert.ok(bot.includes("['intelligence', 'insight', 'Intelligence']"))
  assert.ok(!bot.includes("qbot-reference-tabs"))
  assert.ok(!bot.includes("qbot-network-indicator"))
  assert.ok(!bot.includes("qbot-share-pill"))
  assert.ok(!bot.includes("qbot-model-switch"))
  assert.ok(!bot.includes("qbot-core-selector"))
  assert.ok(bot.includes("qbot-disclaimer"))

  for (const region of ['bs-t', 'bs-n', 'bs-l', 'bs-f']) assert.ok(bot.includes('className="' + region + '"'))
  assert.ok(bot.includes("className={cn('bs-s', searchOpen && 'is-open')}"))

  assert.ok(operatingSystem.includes('grid-template-columns: minmax(0, 1fr) !important;'))
  assert.ok(!operatingSystem.includes('qbot-reference-tabs'))
  assert.ok(!operatingSystem.includes('qbot-network-indicator'))
  assert.ok(!operatingSystem.includes('#f1f0ee'))
  assert.ok(premium.includes('background: #080808 !important'))
  assert.ok(premium.includes('transcript scrolls, composer stays at the bottom'))
  assert.ok(premium.includes('qbot-voice-orb-under-composer {display:none!important}'))
  assert.ok(composerCss.includes('.qbot-composer-live'))
  assert.ok(composerCss.includes('.qbot-composer-experience'))
  assert.ok(!composerCss.includes('qbot-reference-tabs'))
  assert.ok(!composerCss.includes('qbot-network-indicator'))
  assert.ok(!composerCss.includes('qbot-share-pill'))
})

test('full-page Bot sidebar collapses cleanly, restores focus, and closes from backdrop or Escape', async () => {
  const [bot, operatingSystem] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/styles/bot-operating-system.css'),
  ])

  assert.ok(bot.includes('const sidebarToggleRef = useRef<HTMLButtonElement>(null)'))
  assert.ok(bot.includes('const closeSidebar = () =>'))
  assert.ok(bot.includes('className="bsscrim"'))
  assert.ok(bot.includes('onClick={closeSidebar}'))
  assert.ok(bot.includes('aria-expanded={sideShown}'))
  assert.ok(bot.includes('aria-controls="qbot-sidebar"'))
  assert.ok(bot.includes("event.key !== 'Escape'"))
  assert.ok(bot.includes('setSide(window.innerWidth > 980)'))
  assert.ok(operatingSystem.includes('qbot-empty-chat:not(.side-on) .bh > .bib'))
  assert.ok(operatingSystem.includes('qbot-sidebar-compact-v2.qbot-reference-layout:not(.narrow).side-on'))
  assert.ok(operatingSystem.includes('qbot-sidebar-compact-v2.qbot-reference-layout:not(.narrow) > .bm'))
})
