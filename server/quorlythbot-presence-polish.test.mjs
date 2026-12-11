import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const readSource = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('the QuorlythBot close button is a separate far-right header control', async () => {
  const [bot, css] = await Promise.all([
    readSource('src/bot/QuorlythBot.tsx'),
    readSource('src/styles/bot-premium-chat.css'),
  ])
  assert.ok(bot.includes('className="bib qbot-header-close"'))
  assert.ok(bot.includes("aria-label={fullPage ? 'Return to Quorlyth' : 'Close'}"))
  assert.ok(css.includes('.bh > .qbot-header-close'))
  assert.ok(css.includes('position:absolute!important'))
  assert.ok(css.includes('right:clamp(10px,1.5vw,18px)!important'))
  assert.ok(css.includes('flex-wrap:nowrap!important'))
})

test('the Live Talk orb is warmed before session start and the placeholder fades only after a real frame renders', async () => {
  const [bot, composer, component, renderer, css] = await Promise.all([
    readSource('src/bot/QuorlythBot.tsx'),
    readSource('src/bot/QuorlythBotComposer.tsx'),
    readSource('src/bot/Orb.tsx'),
    readSource('src/bot/orb3d.ts'),
    readSource('src/styles/bot-premium-chat.css'),
  ])
  assert.ok(bot.includes('preloadOrbRenderer()'))
  assert.ok(bot.includes("onStartLive={() => { void preloadOrbRenderer().catch(() => undefined); void startLive() }}"))
  assert.ok(composer.includes('liveActive ? onStopLive : onStartLive'))
  assert.ok(component.includes('export function preloadOrbRenderer()'))
  assert.ok(component.includes('void preloadOrbRenderer().then(({ orb3d }) => {'))
  assert.ok(component.includes('qbot-orb-fallback is-ready'))
  assert.ok(renderer.includes('onready?: () => void'))
  assert.ok(renderer.includes('let firstFrameRendered = false'))
  assert.ok(renderer.includes('if (!firstFrameRendered)'))
  assert.ok(renderer.includes('options.onready?.()'))
  assert.ok(css.includes('.qbot-live-orb-visual .qbot-orb-fallback.is-ready'))
  assert.ok(css.includes('visibility:hidden'))
})

test('Live Talk orb presence responds to local microphone energy and cleans up safely', async () => {
  const [client, bot, renderer] = await Promise.all([
    readSource('src/ai/client.ts'),
    readSource('src/bot/QuorlythBot.tsx'),
    readSource('src/bot/orb3d.ts'),
  ])
  assert.ok(client.includes("{ type: 'audio_level'; level: number }"))
  assert.ok(client.includes('createMediaStreamSource(mic)'))
  assert.ok(client.includes('createAnalyser()'))
  assert.ok(client.includes('getByteTimeDomainData(samples as Uint8Array<ArrayBuffer>)'))
  assert.ok(client.includes("type: 'audio_level', level"))
  assert.ok(client.includes('stopInputMeter()'))
  assert.ok(bot.includes("if (event.type === 'audio_level')"))
  assert.ok(bot.includes('robot.current?.lvl?.(event.level)'))
  assert.ok(bot.includes('robot.current?.lvl?.(0)'))
  assert.ok(renderer.includes('audioLevel * 0.3'))
  assert.ok(renderer.includes('audioLevel * 0.2'))
})

test('the first Live Talk phrase starts earlier without changing the selected voice provider', async () => {
  const [bot, server] = await Promise.all([
    readSource('src/bot/QuorlythBot.tsx'),
    readSource('server/openai.mjs'),
  ])
  assert.ok(bot.includes('browserFallbackTimeoutMs: 650'))
  assert.ok(bot.includes('const threshold = firstChunk ? 20 : 54'))
  assert.ok(bot.includes('recognition.continuous = true'))
  assert.ok(bot.includes('prefetchElevenLabsSpeech(chunk, v.ai'))
  assert.ok(server.includes("type: 'semantic_vad', eagerness: 'high'"))
})

test('outgoing QuorlythBot messages use the burnt-orange glass treatment without repainting replies', async () => {
  const css = await readSource('src/styles/bot-premium-chat.css')
  assert.ok(css.includes('.qbot-user-message {'))
  assert.ok(css.includes('linear-gradient(135deg,#E98F5D 0%,#D46B42 48%,#B44D2D 100%)'))
  assert.ok(css.includes('rgba(255,199,161,.5)'))
  assert.ok(css.includes('inset 0 1px 0 rgba(255,245,234,.34)'))
  assert.ok(css.includes('.qbot-user-message > span'))
  assert.ok(css.includes('.qbot-assistant-message'))
})
