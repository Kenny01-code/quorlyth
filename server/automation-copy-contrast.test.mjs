import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('automation integration and workflow guidance use readable black-on-light copy and real social brand marks', async () => {
  const [screen, styles, brand, guided] = await Promise.all([
    source('src/screens/Automations.tsx'),
    source('src/styles/automation-ai.css'),
    source('src/components/SocialBrandIcon.tsx'),
    source('src/components/AutomationGuidedBuilder.tsx'),
  ])

  assert.match(screen, /YOUR INTEGRATION CONTEXT/)
  assert.match(screen, /ACCOUNT CHECK COMPLETE/)
  assert.match(screen, /QuorlythBot uses these connection states when planning a workflow/)
  assert.match(screen, /Capability boundary:/)
  assert.match(screen, /<SocialConnectionMark provider=\{connection\.provider\} \/>/)
  assert.match(screen, /case 'linkedin': return <SocialBrandIcon name="linkedin" \/>/)
  assert.match(brand, /linkedin:\s*'/)
  assert.match(screen, /<AutomationGuidedBuilder/)
  assert.match(guided, /What should Quorlyth do\?/)
  assert.match(guided, /Workspace announcement/)
  assert.match(guided, /Create a workspace task/)
  assert.match(guided, /Send me a notification/)
  assert.match(guided, /LIVE WORKFLOW PREVIEW/)

  assert.match(styles, /\.wa-screen \.wa-connected-services[\s\S]*?background:linear-gradient\(145deg,#FFFCF6 0%,#F2EADB 100%\) !important/)
  assert.match(styles, /\.wa-connected-services :is\(h1,h2,h3,h4,p,span,b,strong,small,em,label\)[\s\S]*?color:#000000 !important/)
  assert.match(styles, /\.wa-connected-services-note[\s\S]*?font-size:13px/)
  assert.match(styles, /\.wa-connected-service b[\s\S]*?font-size:14px/)
  assert.match(styles, /\.wa-runtime-status p[\s\S]*?font-size:13px/)
  assert.match(styles, /\.wa-plain-guide-steps p[\s\S]*?font-size:12px/)
  assert.match(styles, /\.wa-ai-example-prompts>button[\s\S]*?color:#000000 !important/)
})


test('automation integrations show recognizable inline SVG marks in selection, connection and map views', async () => {
  const [brand, provider, connections, canvas, map, styles] = await Promise.all([
    source('src/components/SocialBrandIcon.tsx'),
    source('src/components/AutomationProviderIcon.tsx'),
    source('src/components/AutomationConnections.tsx'),
    source('src/components/WorkflowCanvas.tsx'),
    source('src/components/WorkflowMap.tsx'),
    source('src/styles/automation-ai.css'),
  ])
  for (const name of ['github','discord','slack','google','hubspot','airtable','linear']) {
    assert.ok(brand.includes(name + ': "'), 'Missing inline SVG path for ' + name)
  }
  assert.match(connections, /<AutomationProviderIcon provider=\{provider\.id\} \/>/)
  assert.match(connections, /baseUrl=\{connection\.base_url\} name=\{connection\.name\}/)
  assert.match(connections, /wa-api-service-select/)
  assert.match(provider, /function resolveAutomationProvider/)
  assert.ok(provider.includes('github|api'), 'GitHub host detection is present')
  assert.match(provider, /discord/)
  assert.match(provider, /hubspot/)
  assert.match(canvas, /AutomationProviderIcon provider="slack"/)
  assert.match(canvas, /AutomationProviderIcon provider="google"/)
  assert.match(canvas, /selectedApiConnection\?\.base_url/)
  assert.match(map, /nodeIcon\(node, apiConnections\)/)
  assert.match(styles, /\.automation-provider-icon svg/)
})
