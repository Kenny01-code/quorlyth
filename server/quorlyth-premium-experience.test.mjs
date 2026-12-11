import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('QuorlythBot uses one assistant identity and keeps Smart mode out of the interface', async () => {
  const [bot, composer, views, config] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/bot/views.tsx'),
    source('src/bot/config.ts'),
  ])
  assert.ok(bot.includes('qbot-core-brand'))
  assert.ok(bot.includes('<QuorlythBotComposer'))
  assert.ok(composer.includes('qbot-composer-live'))
  assert.doesNotMatch(bot, /qbot-core-selector|qbot-model-switch|Quorlyth Smart/)
  assert.doesNotMatch(views, /label="Thinking"|Thorough/)
  assert.doesNotMatch(views, /model:\s*'smart'/)
  assert.match(config, /model:\s*'quick'/)
  assert.match(bot, /void bd\.saveSettings\(\{ model: 'quick' \}\)/)
})

test('QuorlythBot uses a premium composer and one orange voice orb', async () => {
  const [bot, composer, css] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/styles/qbot-composer-experience.css'),
  ])
  assert.match(bot, /<QuorlythBotComposer/)
  assert.match(composer, /qbot-composer-experience/)
  assert.match(composer, /qbot-composer-live/)
  assert.match(css, /grid-template-columns:44px minmax\(0,1fr\) auto/)
  assert.match(css, /\.qbot-composer-live/)
  assert.match(css, /\.qbot-composer-round-action/)
  assert.match(css, /\.qbot-composer-send:hover:not\(:disabled\)/)
  assert.match(css, /@media\s*\(max-width:390px\)/)
  assert.match(css, /qbot-composer-footer/)
  assert.doesNotMatch(css, /qbot-reference-tabs|qbot-network-indicator|qbot-share-pill/)
})

test('QuorlythBot chat, composer and workspaces use black, white and burnt orange only', async () => {
  const css = await source('src/styles/bot-premium-chat.css')
  assert.match(css, /qbot-chat-surface[\s\S]*?background: #080808 !important/)
  assert.match(css, /qbot-assistant-message[\s\S]*?background: transparent !important/)
  assert.match(css, /qbot-home-composer[\s\S]*?background: #080808 !important/)
  assert.match(css, /qbot-conversation:not\(\.qbot-chat-surface\):not\(\.qbot-robot-studio-shell\)/)
  assert.match(css, /qbot-robot-studio-shell[\s\S]*?background: #08090b/)
  assert.match(css, /\.mact button[\s\S]*?flex: 0 0 auto !important/)
  assert.match(css, /white-space: nowrap !important/)
  assert.doesNotMatch(css, /qbot-reference-tabs|qbot-network-indicator|qbot-share-pill/)
  assert.doesNotMatch(css, /#91B7FF|#285BD8|#63e8ff|#9957ff/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
})

test('homepage follows the linked reference and leaves the separate copper cover unmounted', async () => {
  const [landing, stage, scene, coverCss, entry] = await Promise.all([
    source('src/screens/Landing.tsx'),
    source('src/components/CreatorCoverStage.tsx'),
    source('src/components/creatorCoverScene.ts'),
    source('src/styles/cover-burnt-orange.css'),
    source('src/main.tsx'),
  ])

  assert.doesNotMatch(landing, /CreatorCoverStage/)
  assert.match(stage, /IntersectionObserver/)
  assert.match(stage, /import\('\.\/creatorCoverScene'\)/)
  assert.match(stage, /rootMargin: '180px 0px'/)
  assert.match(stage, /requestIdleCallback/)
  assert.match(stage, /cancelScheduledMount/)
  assert.match(stage, /setTimeout\(\(\) => \{ void mount\(\) \}, 240\)/)
  assert.match(scene, /from 'three'/)
  assert.match(scene, /TorusKnotGeometry/)
  assert.match(scene, /new Color\(0x9e4327\)/)
  assert.match(scene, /powerPreference: lowPower \? 'low-power' : 'high-performance'/)
  assert.match(scene, /prefers-reduced-motion/)
  assert.match(scene, /document\.visibilityState/)
  assert.match(scene, /renderer\.dispose\(\)/)
  assert.match(coverCss, /@media \(max-width: 760px\)/)
  assert.match(coverCss, /@media \(prefers-reduced-motion: reduce\)/)
  assert.doesNotMatch(entry, /styles\/cover-burnt-orange\.css/)
  assert.doesNotMatch(entry, /from ['"]\.\/components\/creatorCoverScene['"]/)
})


test('sign-in keeps the porcelain styling and shows only a live animated local clock', async () => {
  const [signIn, signInCss, clock, clockScene, oldLuxuryCss] = await Promise.all([
    source('src/screens/SignIn.tsx'),
    source('src/styles/signin-clock.css'),
    source('src/components/SignInClock.tsx'),
    source('src/components/signinClockScene.ts'),
    source('src/styles/signin-luxury.css'),
  ])

  assert.ok(signIn.includes('<SignInClock />'))
  assert.ok(signIn.includes("signin-clock.css"))
  assert.ok(!signIn.includes('SignInGlobe'))
  assert.ok(!signIn.includes('LocalContextPreview'))
  assert.ok(!signIn.includes('getSignInRegion'))
  assert.ok(!signIn.toLowerCase().includes('openstreetmap'))
  assert.ok(!signIn.includes('navigator.geolocation'))
  assert.ok(clock.includes('Intl.DateTimeFormat'))
  assert.ok(clock.includes('setInterval(update, 1000)'))
  assert.ok(clock.includes("import('./signinClockScene')"))
  assert.ok(clock.includes('IntersectionObserver'))
  assert.ok(clockScene.includes("from 'three'"))
  assert.ok(clockScene.includes('hourHand.rotation.z'))
  assert.ok(clockScene.includes('minuteHand.rotation.z'))
  assert.ok(clockScene.includes('secondHand.rotation.z'))
  assert.ok(clockScene.includes('new Date()'))
  assert.ok(clockScene.includes('prefers-reduced-motion'))
  assert.ok(clockScene.includes('document.visibilityState'))
  assert.ok(clockScene.includes('renderer.dispose()'))
  assert.ok(signInCss.includes('#fffefa'))
  assert.match(signInCss, /grid-template-columns: 64px minmax\(0,1fr\) !important/)
  assert.match(signInCss, /width: min\(196px, calc\(100% - 30px\)\) !important/)
  assert.match(signInCss, /height: 82px !important;\s*min-height: 82px !important;\s*max-height: 82px !important/)
  assert.match(signInCss, /q-signin-clock__dial[\s\S]*?width: 64px !important;[\s\S]*?height: 64px !important;/)
  assert.match(signInCss, /width: min\(176px, calc\(100% - 16px\)\) !important/)
  assert.match(signInCss, /height: 72px !important;\s*min-height: 72px !important;\s*max-height: 72px !important/)
  assert.match(signInCss, /width: 54px !important;[\s\S]*?height: 54px !important;/)
  assert.ok(clock.includes('const dialHost = useRef<HTMLDivElement>(null)'))
  assert.ok(clock.includes('mountSignInClock(surface, dialElement)'))
  assert.ok(clock.includes('ref={dialHost} className="q-signin-clock__dial"'))
  assert.match(clockScene, /dialElement\.clientWidth \|\| 64/)
  assert.match(clockScene, /dialElement\.clientHeight \|\| 64/)
  assert.match(clockScene, /camera\.aspect = width \/ height/)
  assert.match(clockScene, /watch\.scale\.setScalar\(0\.81\)/)
  assert.match(clockScene, /new CanvasTexture\(dialTextureCanvas\)/)
  assert.match(clockScene, /guilloché rosette rings/)
  assert.match(clockScene, /new ExtrudeGeometry\(shape/)
  assert.match(clockScene, /twelve individually applied, bevelled hour indices/)
  assert.match(clockScene, /Sapphire crystal/)
  assert.match(clockScene, /crystalReflection/)
  assert.match(clockScene, /\(item as MeshPhysicalMaterial\)\.map\?\.dispose\(\)/)
  assert.doesNotMatch(clockScene, /satelliteTrack|const aura =/)
  assert.ok(signInCss.includes('q-signin-clock__canvas'))
  assert.ok(oldLuxuryCss.includes('.lg > .fm'))
  assert.ok(!oldLuxuryCss.includes('q-signin-live-context'))
  assert.ok(!oldLuxuryCss.includes('q-signin-mini-map'))
})

test('community cover styles provide eight burnt-copper Three.js scenes with saved selection', async () => {
  const [communities, stage, scene, css] = await Promise.all([
    source('src/screens/Communities.tsx'),
    source('src/components/CommunityCoverStage.tsx'),
    source('src/components/creatorCoverScene.ts'),
    source('src/styles/community-cover-three.css'),
  ])

  for (const key of ["key: 'a'", "key: 'b'", "key: 'c'", "key: 'd'", "key: 'e'", "key: 'f'", "key: 'g'", "key: 'h'"]) {
    assert.ok(communities.includes(key), 'Missing cover ' + key)
  }
  assert.ok(communities.includes('CoverStylePicker value={f.cover}'))
  assert.ok(communities.includes('a.saveCommunity(c.id, { cover: key })'))
  assert.ok(communities.includes("<CommunityCoverStage coverStyle={c.cover || 'a'} />"))
  assert.ok(stage.includes('mountCreatorCoverScene(surface, element, coverStyle)'))
  assert.ok(stage.includes('}, [coverStyle])'))
  for (const key of ['b', 'c', 'd', 'e', 'f', 'g', 'h']) {
    assert.ok(scene.includes("activeStyle === '" + key + "'"), 'Missing Three.js scene ' + key)
  }
  assert.ok(scene.includes('TorusKnotGeometry'))
  assert.ok(scene.includes('IcosahedronGeometry'))
  assert.ok(scene.includes('OctahedronGeometry'))
  assert.ok(scene.includes('prefers-reduced-motion'))
  assert.ok(scene.includes('document.visibilityState'))
  assert.ok(scene.includes('renderer.dispose()'))
  assert.ok(css.includes('cover-option__check'))
  assert.ok(css.includes('#d16a43'))
  assert.ok(css.includes('prefers-reduced-motion: reduce'))
})

test('QuorlythBot gives Live Talk, voice recording and voice typing distinct states', async () => {
  const [bot, composer, css, main] = await Promise.all([
    source('src/bot/QuorlythBot.tsx'),
    source('src/bot/QuorlythBotComposer.tsx'),
    source('src/styles/qbot-composer-experience.css'),
    source('src/main.tsx'),
  ])

  assert.doesNotMatch(bot, /voiceOrbVisible|qbot-voice-orb-under-composer/)
  assert.ok(bot.includes("import { Orb, preloadOrbRenderer } from './Orb'"))
  assert.match(bot, /live && <div className=\{cn\('qbot-live-orb-stage'/)
  assert.match(bot, /<Orb ref=\{robot\} theme="burnished" active defer=\{false\} calm=\{false\} drag=\{false\} \/>/)
  assert.match(bot, /<QuorlythBotComposer/)
  assert.match(bot, /qbot-live-session-meta/)
  assert.match(bot, /onStartLive=\{\(\) => \{ void preloadOrbRenderer\(\)/)
  assert.match(bot, /onStopLive=\{stopLive\}/)
  assert.match(composer, /Voice typing/)
  assert.match(composer, /Voice message/)
  assert.match(composer, /MediaRecorder/)
  assert.match(composer, /getUserMedia/)
  assert.match(composer, /pauseVoiceRecording/)
  assert.match(composer, /paused \? 'play' : 'pause'/)
  assert.match(composer, /resumeVoiceRecording/)
  assert.match(composer, /discardVoiceRecording/)
  assert.match(composer, /onVoiceTyping\(\)/)
  assert.match(composer, /onStopLive : onStartLive/)
  assert.match(css, /\.qbot-composer-live/)
  assert.match(css, /\.qbot-composer-primary-action/)
  assert.match(css, /\.qbot-composer-recorder/)
  assert.match(css, /\.qbot-composer-drop-overlay/)
  assert.doesNotMatch(css, /qbot-network-indicator|qbot-reference-tabs|qbot-share-pill/)
  assert.equal(main.includes('OfflineStatus'), false)
  assert.equal(main.includes('offline-status.css'), false)
})

test('burnt-orange Three.js cover adds sculptural depth without removing performance guards', async () => {
  const [scene, coverCss, stage] = await Promise.all([
    source('src/components/creatorCoverScene.ts'),
    source('src/styles/cover-burnt-orange.css'),
    source('src/components/CreatorCoverStage.tsx'),
  ])

  assert.match(scene, /signalCore/)
  assert.match(scene, /orbitTrace/)
  assert.match(scene, /satelliteGeometry/)
  assert.match(scene, /lowPower \? 24 : 40/)
  assert.match(scene, /prefers-reduced-motion/)
  assert.match(scene, /document\.visibilityState/)
  assert.match(scene, /renderer\.dispose\(\)/)
  assert.match(coverCss, /\.qth-cover-stage::before/)
  assert.match(coverCss, /@media \(max-width: 760px\)/)
  assert.match(coverCss, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(stage, /IntersectionObserver/)
  assert.match(stage, /import\('\.\/creatorCoverScene'\)/)
})


test('sign-in actions explain network failures without exposing raw browser fetch errors', async () => {
  const signIn = await source('src/screens/SignIn.tsx')
  assert.match(signIn, /function friendlyAuthError\(error: unknown, fallback: string\)/)
  assert.match(signIn, /You are offline\. Reconnect to the internet and try again\./)
  assert.match(signIn, /Quorlyth could not reach the sign-in service\./)
  assert.match(signIn, /toast\(friendlyAuthError\(er,/)
})


test('QuorlythBot full-page chat keeps a compact composer and clean collision-free header', async () => {
  const css = await source('src/styles/bot-premium-chat.css')
  assert.match(css, /qbot-fullpage\.qbot-reference-layout\.qbot-has-messages > \.bm > \.bc\.qbot-home-composer[\s\S]*?background: #080808 !important/)
  assert.match(css, /qbot-conversation > \.ast-log > \.am\.ma[\s\S]*?width: 100% !important/)
  assert.match(css, /qbot-assistant-message \.mact button[\s\S]*?white-space: nowrap !important/)
  assert.match(css, /\.bh \{[\s\S]*?display: flex !important/)
  assert.match(css, /grid-template-columns: 40px minmax\(0,1fr\) 40px 40px 44px/)
  assert.match(css, /qbot-voice-orb-under-composer/)
  assert.doesNotMatch(css, /qbot-reference-tabs|qbot-network-indicator|qbot-share-pill/)
  assert.match(css, /@media \(max-width: 390px\)/)
})

test('the service worker upgrades the shell cache and precaches the public build manifest', async () => {
  const worker = await source('public/sw.js')
  assert.match(worker, /const CACHE = 'quorlyth-shell-v4'/)
  assert.ok(worker.includes('offline-manifest.json'))
  assert.doesNotMatch(worker, /quorlyth-shell-v1/)
  assert.match(worker, /key\.startsWith\('quorlyth-shell-'\) && key !== CACHE/)
  assert.match(worker, /self\.skipWaiting\(\)/)
  assert.match(worker, /self\.clients\.claim\(\)/)
})
