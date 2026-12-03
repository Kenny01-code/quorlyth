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

test('desktop navigation restores the reference layout outside the compact-menu breakpoint', async () => {
  const [responsive, finalCss, appCss] = await Promise.all([
    source('src/styles/responsive-navigation-work.css'),
    source('src/styles/navigation-contrast-final.css'),
    source('src/styles/app.css'),
  ])

  const unifiedStart = responsive.indexOf('/* Unified Quorlyth destination menu.')
  assert.ok(unifiedStart >= 0, 'compact navigation overrides are present')
  const wrapper = responsive.slice(0, unifiedStart)
  assert.match(wrapper, /@media \\(max-width: 1180px\\) \\{\\s*$/, 'compact overrides are scoped to compact screens')

  const desktopStart = responsive.indexOf('@media(min-width:1025px)', unifiedStart)
  const desktopEnd = responsive.indexOf('@media(max-width:1024px)', desktopStart)
  assert.ok(desktopStart >= 0 && desktopEnd > desktopStart, 'desktop inline-navigation rules remain available in the compact layer')
  const desktop = responsive.slice(desktopStart, desktopEnd)
  assert.match(desktop, /#nav \\.navmain \\.nav-item/)
  assert.match(desktop, /min-height:38px!important/)
  assert.match(desktop, /font-size:10\\.5px!important/)
  assert.match(desktop, /width:15px!important/)
  assert.match(desktop, /#nav \\.nav-mobile-current \\{display:none!important\\}/)
  assert.match(desktop, /\\.nav-shell > \\.nav-mobile-panel,[\\s\\S]*?display:none!important/)

  assert.doesNotMatch(finalCss, /@media \\(min-width: 1025px\\)/, 'no oversized desktop-only override remains')
  assert.match(appCss, /@media\\(max-width:1500px\\)\\{\\.navmain button span\\{display:none\\}\\.navmain button\\.on span\\{display:inline\\}\\}/)
})
