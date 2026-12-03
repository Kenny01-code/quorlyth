import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('deferred mobile dropdown retains its previous tablet and phone sizing', async () => {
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
  assert.match(css, /grid-auto-rows: minmax\(70px, auto\) !important/)
  assert.match(css, /min-height: 70px !important/)
  assert.match(css, /font-size: 15px !important/)
  assert.match(css, /@media \(max-width: 600px\)[\s\S]*?grid-auto-rows: minmax\(54px, auto\) !important/)
  assert.match(css, /min-height: 54px !important/)
  assert.match(css, /border-radius: 999px !important/)
  assert.match(css, /background: linear-gradient\(105deg, #FBF5EA 0%, #F4EBDD 100%\) !important/)
})

test('desktop navigation uses larger, more legible sizing without opening the dropdown', async () => {
  const [responsive, finalCss] = await Promise.all([
    source('src/styles/responsive-navigation-work.css'),
    source('src/styles/navigation-contrast-final.css'),
  ])
  const start = responsive.indexOf('@media(min-width:1025px)')
  const end = responsive.indexOf('@media(max-width:1024px)', start)
  assert.ok(start >= 0 && end > start, 'desktop navigation breakpoint is present')

  const desktop = responsive.slice(start, end)
  assert.match(desktop, /#nav \.navwrap\s*\{[\s\S]*?display:flex!important/)
  assert.match(desktop, /#nav \.navmain\s*\{[\s\S]*?display:flex!important/)
  assert.match(desktop, /#nav \.nav-mobile-current \{display:none!important\}/)
  assert.match(desktop, /\.nav-shell > \.nav-mobile-panel,[\s\S]*?display:none!important/)

  const overrideStart = finalCss.indexOf('@media (min-width: 1025px)')
  assert.ok(overrideStart >= 0, 'desktop sizing override is present')
  const desktopSizing = finalCss.slice(overrideStart)
  assert.match(desktopSizing, /min-height: 68px !important/)
  assert.match(desktopSizing, /min-height: 44px !important/)
  assert.match(desktopSizing, /font-size: clamp\(11px, \.88vw, 13px\) !important/)
  assert.match(desktopSizing, /width: 44px !important/)
})
