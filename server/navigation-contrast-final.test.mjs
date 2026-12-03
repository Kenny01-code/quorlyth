import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('responsive destination menu preserves readable labels and an opaque high-contrast surface', async () => {
  const [nav, main, css] = await Promise.all([
    source('src/components/Nav.tsx'),
    source('src/main.tsx'),
    source('src/styles/navigation-contrast-final.css'),
  ])

  assert.match(nav, /className="nav-mobile-current__icon" aria-hidden="true"><i \/><i \/><i \/><\/span>/)
  assert.match(nav, /aria-label=\{mobileMenuOpen \? 'Close navigation menu' : 'Open navigation menu'\}/)
  assert.match(main, /navigation-contrast-final\.css/)
  assert.match(css, /background-color: #191A1C !important/)
  assert.match(css, /background-image: linear-gradient\(145deg, #252628 0%, #191A1C 52%, #141517 100%\) !important/)
  assert.match(css, /\.nav-shell > \.nav-mobile-panel \.nav-mobile-item > span\s*\{[\s\S]*?display: block !important/)
  assert.match(css, /visibility: visible !important/)
  assert.match(css, /opacity: 1 !important/)
  assert.match(css, /color: inherit !important/)
  assert.match(css, /font-size: 15px !important/)
  assert.match(css, /border-radius: 999px !important/)
  assert.match(css, /background: linear-gradient\(105deg, #FBF5EA 0%, #F4EBDD 100%\) !important/)
})

test('menu remains two-column on compact tablets and becomes one-column on phones', async () => {
  const css = await source('src/styles/navigation-contrast-final.css')
  assert.match(css, /@media \(max-width: 1024px\)[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/)
  assert.match(css, /@media \(max-width: 600px\)[\s\S]*?grid-template-columns: minmax\(0, 1fr\) !important/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
})
