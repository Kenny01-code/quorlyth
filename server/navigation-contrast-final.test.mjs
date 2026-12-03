import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('compact dropdown keeps its panel design while items match desktop navigation sizing', async () => {
  const [nav, main, css] = await Promise.all([
    source('src/components/Nav.tsx'),
    source('src/main.tsx'),
    source('src/styles/navigation-contrast-final.css'),
  ])

  assert.match(nav, /className="nav-mobile-current__icon" aria-hidden="true"><i \/><i \/><i \/><\/span>/)
  assert.match(nav, /aria-label=\{mobileMenuOpen \? 'Close navigation menu' : 'Open navigation menu'\}/)
  assert.match(main, /navigation-contrast-final\.css/)

  // Keep the tablet dropdown panel, its two-column grid, background and rounded shell.
  assert.match(css, /background-color: #191A1C !important/)
  assert.match(css, /background-image: linear-gradient\(145deg, #252628 0%, #191A1C 52%, #141517 100%\) !important/)
  assert.match(css, /border-radius: 30px !important/)
  assert.match(css, /padding: 14px !important/)
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/)
  assert.match(css, /grid-auto-rows: minmax\(38px, auto\) !important/)
  assert.match(css, /gap: 10px !important/)

  // The destination tiles now match the desktop links: 38px high, 15px icons,
  // 10.5px labels, 5px icon gap, 7x8px padding and 12px corners.
  assert.match(css, /height: 38px !important/)
  assert.match(css, /min-height: 38px !important/)
  assert.match(css, /padding: 7px 8px !important/)
  assert.match(css, /gap: 5px !important/)
  assert.match(css, /border-radius: 12px !important/)
  assert.match(css, /font-size: 10\.5px !important/)
  assert.match(css, /font-weight: 620 !important/)
  assert.match(css, /line-height: 1 !important/)
  assert.match(css, /flex: 0 0 15px !important/)
  assert.match(css, /width: 15px !important/)
  assert.match(css, /height: 15px !important/)
  assert.match(css, /white-space: nowrap !important/)
  assert.match(css, /background: linear-gradient\(105deg, #FBF5EA 0%, #F4EBDD 100%\) !important/)

  // Phone screens retain the single-column panel and its original shell spacing.
  const phone = css.slice(css.indexOf('@media (max-width: 600px)'))
  assert.match(phone, /top: calc\(100% \+ 8px\) !important/)
  assert.match(phone, /padding: 9px !important/)
  assert.match(phone, /border-radius: 22px !important/)
  assert.match(phone, /grid-template-columns: minmax\(0, 1fr\) !important/)
  assert.match(phone, /grid-auto-rows: minmax\(38px, auto\) !important/)
  assert.match(phone, /gap: 7px !important/)
  assert.match(phone, /height: 38px !important/)
  assert.match(phone, /padding: 7px 8px !important/)
  assert.match(phone, /font-size: 10\.5px !important/)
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
  assert.match(wrapper, /@media \(max-width: 1024px\) \{\s*$/, 'compact overrides are scoped to compact screens')

  const desktopStart = responsive.indexOf('@media(min-width:1025px)', unifiedStart)
  const desktopEnd = responsive.indexOf('@media(max-width:1024px)', desktopStart)
  assert.ok(desktopStart >= 0 && desktopEnd > desktopStart, 'desktop inline-navigation rules remain available in the compact layer')
  const desktop = responsive.slice(desktopStart, desktopEnd)
  assert.match(desktop, /#nav \.navmain \.nav-item/)
  assert.match(desktop, /min-height:38px!important/)
  assert.match(desktop, /font-size:10\.5px!important/)
  assert.match(desktop, /width:15px!important/)
  assert.match(desktop, /#nav \.nav-mobile-current \{display:none!important\}/)
  assert.match(desktop, /\.nav-shell > \.nav-mobile-panel,[\s\S]*?display:none!important/)

  assert.doesNotMatch(finalCss, /@media \(min-width: 1025px\)/, 'no oversized desktop-only override remains')
  assert.match(appCss, /@media\(max-width:1500px\)\{\.navmain button span\{display:none\}\.navmain button\.on span\{display:inline\}\}/)
})
