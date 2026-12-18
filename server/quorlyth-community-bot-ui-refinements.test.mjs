import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('individual community cover is character-free and its headline and supporting line stay readable', async () => {
  const [screen, css] = await Promise.all([
    source('src/screens/Communities.tsx'),
    source('src/styles/community-cover-three.css'),
  ])
  assert.doesNotMatch(screen, /ccv-space-cover__companions/)
  assert.match(screen, /creator-companion-03\.svg/)
  assert.match(css, /#FFF7F0!important/)
  assert.match(css, /#E9D7CA!important/)
  assert.match(css, /text-shadow:0 3px 24px rgba\(0,0,0,.68\)/)
})

test('community discovery indicators, badges and loading states use refined motion with reduced-motion support', async () => {
  const [screen, css] = await Promise.all([
    source('src/screens/Communities.tsx'),
    source('src/styles/community-companions.css'),
  ])
  assert.match(screen, /className="community-explorer__signal"/)
  assert.match(screen, /function CommunityLoadingState/)
  assert.match(screen, /CommunityLoadingState label="Loading community members"/)
  assert.match(screen, /CommunityLoadingState label="Loading contributor activity"/)
  assert.match(css, /qCommunitySignalPulse/)
  assert.match(css, /qCommunitySignalSheen/)
  assert.match(css, /qCommunityBadgeEnter/)
  assert.match(css, /qCommunityLoaderDot/)
  assert.match(css, /prefers-reduced-motion:reduce/)
})

test('My projects cards use light surfaces and dark, legible text', async () => {
  const [screen, css] = await Promise.all([
    source('src/screens/Work.tsx'),
    source('src/styles/my-projects-cards.css'),
  ])
  assert.match(screen, /my-projects-cards\.css/)
  assert.match(css, /\.work-hub__content:has\(\.sw-project-list\)/)
  assert.match(css, /background:linear-gradient\(145deg,#FFFFFF,#FBF7F1\)!important/)
  assert.match(css, /color:#171310!important/)
  assert.match(css, /color:#51483F!important/)
  assert.match(css, /prefers-reduced-motion:reduce/)
})

test('all connected account providers use their real inline brand SVGs', async () => {
  const [settings, brands, css] = await Promise.all([
    source('src/components/SocialAccountsSettings.tsx'),
    source('src/components/SocialBrandIcon.tsx'),
    source('src/styles/social-sharing.css'),
  ])
  assert.match(settings, /SocialBrandIcon name=\{connection\.provider as SocialBrandName\}/)
  assert.match(settings, /SocialBrandIcon name=\{provider\.id as SocialBrandName\}/)
  assert.doesNotMatch(settings, /connection\.provider === 'google' \|\| connection\.provider === 'slack'/)
  assert.doesNotMatch(settings, /provider\.id === 'google' \|\| provider\.id === 'slack'/)
  assert.match(brands, /if \(name === 'x' \|\| name === 'github'\)/)
  assert.match(brands, /fill="#080807"/)
  assert.match(css, /\.q-brand-svg-x,[\s\S]*?\.q-brand-svg-github\s*\{[\s\S]*?color:#080807!important/)
  assert.match(css, /background:#FFFCF6/)
  for (const brand of ['google','slack','github']) assert.match(brands, new RegExp('\\b' + brand + ':'))
  assert.match(brands, /fill="#4285F4"/)
  assert.match(brands, /fill="#34A853"/)
  assert.match(brands, /fill="#EA4335"/)
  assert.match(brands, /fill="#E01E5A"/)
  assert.match(brands, /fill="#2EB67D"/)
  assert.match(brands, /fill="#36C5F0"/)
  assert.match(brands, /fill="#ECB22E"/)
  const automation = await source('src/components/AutomationProviderIcon.tsx')
  assert.match(automation, /SocialBrandIcon name=\{brand\}/)
  assert.match(css, /\.q-brand-svg-google/)
  assert.match(css, /\.q-brand-svg-slack/)
  assert.match(css, /\.q-brand-svg-github/)
  assert.match(css, /\.q-brand-svg-discord/)
})

test('Bot attachment studio stages rich media previews and voice recordings in one dedicated composer', async () => {
  const [bot, composer, styles] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/styles/qbot-composer-experience.css'),
  ])
  assert.match(bot, /<QuorlythBotComposer/)
  assert.match(bot, /voiceDurationMs/)
  assert.match(composer, /URL\.createObjectURL\(file\)/)
  assert.match(composer, /URL\.revokeObjectURL\(url\)/)
  assert.match(composer, /className=\{\x27qbot-composer-file-card/)
  assert.match(composer, /<audio controls/)
  assert.match(composer, /MediaRecorder/)
  assert.match(composer, /getUserMedia/)
  assert.match(composer, /Finish & attach/)
  assert.match(composer, /Voice typing/)
  assert.match(styles, /\.qbot-composer-dock/)
  assert.match(styles, /\.qbot-composer-staged__grid/)
  assert.match(styles, /\.qbot-composer-waveform/)
  assert.match(styles, /prefers-reduced-motion/)
})

test('Live Talk renders only the centered orb while preserving voice-state animation', async () => {
  const [bot, orb, renderer, css] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/Orb.tsx'),
    source('src/bot/orb3d.ts'),
    source('src/styles/bot-premium-chat.css'),
  ])
  assert.ok(bot.includes("import { Orb, preloadOrbRenderer } from './Orb'"))
  assert.match(bot, /live && <div className=\{cn\('qbot-live-orb-stage'/)
  assert.match(bot, /<Orb ref=\{robot\} theme="burnished" active defer=\{false\} calm=\{false\} drag=\{false\} \/>/)
  assert.match(bot, /data-state=\{live\.state\}/)
  assert.match(bot, /aria-label="Live Talk active"/)
  assert.doesNotMatch(bot, /qbot-live-orb-copy|QUORLYTH LIVE|Listening to you|The voice orb responds/)
  assert.doesNotMatch(bot, /qbot-live-log|qbot-live-user|qbot-live-bot/)
  assert.match(orb, /import\('\.\/orb3d'\)/)
  assert.match(renderer, /const shell = new Mesh/)
  assert.match(renderer, /clearcoatRoughness: 0\.022/)
  assert.match(renderer, /mode === 'speaking'/)
  assert.match(css, /\.qbot-live-orb-stage/)
  assert.match(css, /qbot-live-orb-visual canvas/)
  assert.match(css, /justify-content:center!important/)
  assert.match(css, /background:transparent!important/)
  assert.doesNotMatch(css, /qbot-live-orb-copy|qbot-live-orb-eyebrow|qbotLiveSignal/)
})
