import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('mobile destination menu preserves its current visual treatment and readable labels', async () => {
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
  assert.match(css, /font-size: 14px !important/)
  assert.match(css, /border-radius: 999px !important/)
  assert.match(css, /background: linear-gradient\(105deg, #FBF5EA 0%, #F4EBDD 100%\) !important/)
})

test('tablet and phone dropdowns use compact reference dimensions without changing their layouts', async () => {
  const css = await source('src/styles/navigation-contrast-final.css')

  assert.match(css, /@media \(max-width: 1024px\)[\s\S]*?width: min\(560px, 100%\) !important/)
  assert.match(css, /max-height: min\(68dvh, 540px\) !important/)
  assert.match(css, /padding: 11px !important/)
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/)
  assert.match(css, /grid-auto-rows: minmax\(64px, auto\) !important/)
  assert.match(css, /min-height: 64px !important/)

  assert.match(css, /@media \(max-width: 600px\)[\s\S]*?width: min\(310px, calc\(100vw - 14px\)\) !important/)
  assert.match(css, /grid-template-columns: minmax\(0, 1fr\) !important/)
  assert.match(css, /grid-auto-rows: minmax\(54px, auto\) !important/)
  assert.match(css, /min-height: 54px !important/)
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
})

test('larger screens keep navigation inline and hide the dropdown menu', async () => {
  const css = await source('src/styles/responsive-navigation-work.css')
  const start = css.indexOf('@media(min-width:1025px)')
  const end = css.indexOf('@media(max-width:1024px)', start)
  assert.ok(start >= 0 && end > start, 'desktop navigation breakpoint is present')

  const desktop = css.slice(start, end)
  assert.match(desktop, /#nav \.navwrap\s*\{[\s\S]*?display:flex!important/)
  assert.match(desktop, /#nav \.navmain\s*\{[\s\S]*?display:flex!important/)
  assert.match(desktop, /#nav \.nav-mobile-current \{display:none!important\}/)
  assert.match(desktop, /\.nav-shell > \.nav-mobile-panel,[\s\S]*?display:none!important/)
})
