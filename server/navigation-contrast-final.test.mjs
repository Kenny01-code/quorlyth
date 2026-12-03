import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('compact dropdown uses soft rounded tiles and a smaller panel on tablets and phones', async () => {
  const [nav, main, css] = await Promise.all([
    source('src/components/Nav.tsx'),
    source('src/main.tsx'),
    source('src/styles/navigation-contrast-final.css'),
  ])

  assert.match(nav, /className="nav-mobile-current__icon" aria-hidden="true"><i \/><i \/><i \/><\/span>/)
  assert.match(nav, /aria-label=\{mobileMenuOpen \? 'Close navigation menu' : 'Open navigation menu'\}/)
  assert.match(main, /navigation-contrast-final\.css/)

  // Tablet panel is narrower and more compact, while its dark surface and two-column grid remain.
  assert.match(css, /background-color: #191A1C !important/)
  assert.match(css, /background-image: linear-gradient\(145deg, #252628 0%, #191A1C 52%, #141517 100%\) !important/)
  assert.match(css, /width: min\(480px, 100%\) !important/)
  assert.match(css, /max-width: min\(480px, calc\(100vw - 24px\)\) !important/)
  assert.match(css, /max-height: min\(62dvh, 500px\) !important/)
  assert.match(css, /padding: 12px !important/)
  assert.match(css, /border-radius: 24px !important/)
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important/)
  assert.match(css, /grid-auto-rows: minmax\(38px, auto\) !important/)
  assert.match(css, /gap: 8px !important/)

  // Destination tiles retain desktop dimensions but use the previous softer rounded-rectangle shape.
  assert.match(css, /height: 38px !important/)
  assert.match(css, /min-height: 38px !important/)
  assert.match(css, /padding: 7px 8px !important/)
  assert.match(css, /gap: 5px !important/)
  assert.match(css, /border-radius: 16px !important/)
  assert.match(css, /font-size: 10\.5px !important/)
  assert.match(css, /font-weight: 620 !important/)
  assert.match(css, /line-height: 1 !important/)
  assert.match(css, /flex: 0 0 15px !important/)
  assert.match(css, /width: 15px !important/)
  assert.match(css, /height: 15px !important/)
  assert.match(css, /white-space: nowrap !important/)
  assert.match(css, /background: linear-gradient\(105deg, #FBF5EA 0%, #F4EBDD 100%\) !important/)

  // The dropdown reveals smoothly, staggers destination rows and respects reduced-motion settings.
  assert.ok(css.includes('animation: quorlythMenuDropdownIn .24s'))
  assert.ok(css.includes('animation: quorlythMenuItemIn .26s'))
  assert.ok(css.includes('@keyframes quorlythMenuDropdownIn'))
  assert.ok(css.includes('@keyframes quorlythMenuItemIn'))
  assert.ok(css.includes('.nav-mobile-item:nth-child(8) { animation-delay: 126ms; }'))
  const reducedMotion = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.ok(reducedMotion.includes('animation: none !important'))

  // Phone panel stays one column and is capped at a more modest width and height.
  const phone = css.slice(css.indexOf('@media (max-width: 600px)'))
  assert.match(phone, /top: calc\(100% \+ 8px\) !important/)
  assert.match(phone, /width: min\(360px, calc\(100vw - 24px\)\) !important/)
  assert.match(phone, /max-width: calc\(100vw - 24px\) !important/)
  assert.match(phone, /max-height: min\(58dvh, 420px\) !important/)
  assert.match(phone, /padding: 8px !important/)
  assert.match(phone, /border-radius: 20px !important/)
  assert.match(phone, /grid-template-columns: minmax\(0, 1fr\) !important/)
  assert.match(phone, /grid-auto-rows: minmax\(38px, auto\) !important/)
  assert.match(phone, /gap: 6px !important/)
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


test('Growth platform metrics notice uses clear white, high-contrast writeup styling', async () => {
  const [growth, css] = await Promise.all([
    source('src/screens/Growth.tsx'),
    source('src/styles/growth.css'),
  ])

  assert.ok(growth.includes('Internal platform metrics. Community and idea content is not included in this event ledger. Access is limited by Supabase row-level security to verified platform administrators.'))
  assert.ok(css.includes('.growth-footnote{font-size:12px;line-height:1.6;color:#FFFFFF!important'))
  assert.ok(css.includes('border-left:3px solid #EF784B'))
  assert.ok(css.includes('background:rgba(255,255,255,.045)'))
})
