import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const readSource = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('the first-visit welcome begins during startup and finishes quickly', async () => {
  const [app, intro] = await Promise.all([
    readSource('src/App.tsx'),
    readSource('src/components/Intro.tsx'),
  ])
  assert.match(app, /if \(!a\.ready && loc\.pathname === '\/'\)[\s\S]{0,420}Intro replay=\{replay\} onDone=\{completeIntro\}/)
  assert.match(app, /if \(!a\.ready\) return \([\s\S]{0,420}Intro replay=\{replay\} onDone=\{completeIntro\}/)
  assert.match(intro, /setTimeout\(\(\) => setOut\(true\), 1850\)/)
  assert.match(intro, /setTimeout\(onDone, 2350\)/)
  assert.match(intro, /className="qth-intro-skip"/)
  assert.match(intro, /prefers-reduced-motion/)
})

test('welcome styling uses the Quorlyth warm palette with strong light-on-dark copy', async () => {
  const css = await readSource('src/styles/welcome-experience.css')
  assert.match(css, /#100b08/)
  assert.match(css, /#fffaf5/)
  assert.match(css, /#f0d8c8/)
  assert.match(css, /#f97316/)
  assert.match(css, /prefers-reduced-motion/)
  assert.match(css, /min-height: 44px/)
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
