import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const readSource = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('the original Quorlyth welcome animation is preserved exactly', async () => {
  const [app, intro, css] = await Promise.all([
    readSource('src/App.tsx'),
    readSource('src/components/Intro.tsx'),
    readSource('src/styles/app.css'),
  ])
  assert.ok(intro.includes('Opening animation: the mark draws itself, then QUORLYTH appears letter by letter'))
  assert.ok(intro.includes('<Logo size={150} />'))
  assert.ok(intro.includes('setTimeout(() => setOut(true), 6400)'))
  assert.ok(intro.includes('setTimeout(onDone, 7700)'))
  assert.ok(intro.includes('onClick={skip} key={replay}'))
  assert.ok(intro.includes('setTimeout(onDone, 900)'))
  assert.ok(!intro.includes('welcome-experience.css'))
  assert.ok(!intro.includes('qth-intro-mark'))
  assert.ok(!intro.includes('qth-intro-skip'))
  assert.ok(app.includes("intro && loc.pathname !== '/bot'"))
  assert.ok(app.includes('<Intro replay={replay}'))
  assert.ok(!app.includes('completeIntro'))
  assert.ok(css.includes('#intro{position:fixed;inset:0;z-index:100;background:radial-gradient'))
  assert.ok(css.includes('.ib .lp{stroke-dasharray:1;animation:dw 2.2s'))
  assert.ok(css.includes('@keyframes ls{from{letter-spacing:.9em'))
  assert.ok(css.includes('@keyframes lw{from{width:0;opacity:0}'))
})

test('homepage motion styles are loaded with the lazy homepage, not every route', async () => {
  const [main, landing] = await Promise.all([
    readSource('src/main.tsx'),
    readSource('src/screens/Landing.tsx'),
  ])
  assert.doesNotMatch(main, /styles\/landing-motion\.css/)
  assert.match(landing, /styles\/landing-motion\.css/)
})

test('Vite keeps Three.js separate and splits reusable core vendor dependencies', async () => {
  const vite = await readSource('vite.config.ts')
  assert.match(vite, /node_modules\/three/)
  assert.match(vite, /node_modules\/@supabase\//)
  assert.match(vite, /node_modules\/react-router/)
  assert.match(vite, /node_modules\/react\//)
})
