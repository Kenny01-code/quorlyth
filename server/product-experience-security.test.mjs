import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('landing copy is fixed and the editorial reveal respects reduced motion', async () => {
  const [landing, styles] = await Promise.all([
    source('src/screens/Landing.tsx'),
    source('src/styles/extra.css'),
  ])

  assert.ok(landing.includes("headline: 'Make your community part of what comes next.'"))
  assert.ok(landing.includes("support: 'Bring people, ideas and collaboration into one considered space. See what resonates, make the final call, and credit every contribution.'"))
  assert.ok(landing.includes("headline: 'Good ideas find their people.'"))
  assert.ok(landing.includes("support: 'Gather input, see the signal behind it, and choose what moves forward—without losing sight of who helped shape it.'"))
  assert.match(landing, /<p className="eyebrow">INSIDE QUORLYTH<\/p>/)
  assert.match(landing, /ROTATING_SUPPORT_COPY = \[HERO_COPY\.support, PREVIEW_COPY\.support\]/)
  assert.match(landing, /function RotatingEditorialCopy/)
  assert.match(landing, /window\.setInterval/)
  assert.match(landing, /qth-editorial-word/)
  assert.match(styles, /@keyframes qthEditorialWordReveal/)
  assert.match(styles, /prefers-reduced-motion:reduce[\s\S]*?\.qth-editorial-word/)
})

test('the automation builder starts with a guided setup and keeps execution under user control', async () => {
  const [automations, canvas, runtime, worker, migration, automationCore, architecture, guided] = await Promise.all([
    source('src/screens/Automations.tsx'),
    source('src/components/WorkflowCanvas.tsx'),
    source('src/components/AutomationRuntime.tsx'),
    source('supabase/functions/automation-worker/index.ts'),
    source('supabase/migrations/20261105111008_persistent_automation_worker.sql'),
    source('src/lib/automation.ts'),
    source('src/screens/Architecture.tsx'),
    source('src/components/AutomationGuidedBuilder.tsx'),
  ])

  assert.match(automations, /Build with QuorlythBot/)
  assert.match(automations, /Create automation/)
  assert.match(automations, /<AutomationGuidedBuilder/)
  assert.match(guided, /What should Quorlyth do\?/)
  assert.match(guided, /LIVE WORKFLOW PREVIEW/)
  assert.match(guided, /Build with QuorlythBot/)
  assert.doesNotMatch(automations, /<details className="wa-ai-advanced">/)
  assert.match(automations, /Nothing runs in the background until you activate it/)
  assert.match(automations, /usedSafeNotificationFallback/)
  assert.match(automations, /Choose a workspace in Automation advanced options/)
  assert.doesNotMatch(automations, /aiProjectChoice \|\| raw\.projectId/)
  assert.match(automations, /String\(projectChoice \|\| raw\.projectId/)
  assert.match(automations, /Run sample test/)
  assert.match(automations, /does not wait for or simulate a real project deadline/)
  assert.match(automations, /window\.confirm\(/)
  assert.match(automations, /isPersistentRuntime = app\.backend\?\.auth\.mode === 'supabase'/)
  assert.match(automations, /id: 'webhook'/)
  assert.match(automations, /Object\.keys\(TRIGGER_INFO\) as WorkflowTrigger\[\]/)
  assert.match(automations, /isSafeWorkflowWebhookUrl\(url\)/)
  assert.match(automations, /connected_services: connectedServiceContext/)
  assert.match(automations, /MAX_WORKFLOW_ACTIONS/)
  assert.match(automationCore, /MAX_WORKFLOW_ACTIONS = 128/)
  assert.match(automationCore, /MAX_WORKFLOW_WEBHOOKS = 3/)
  assert.match(worker, /MAX_WORKFLOW_ACTIONS = 128/)
  assert.match(worker, /MAX_WORKFLOW_WEBHOOKS = 3/)
  assert.match(canvas, /Up to 128 action steps are supported/)
  assert.match(architecture, /loadSocialAccounts/)
  assert.match(architecture, /The architecture follows your connections/)
  assert.doesNotMatch(architecture, /event-triggered workflows currently run while a Quorlyth session is active/)
  assert.match(canvas, /For signed-in accounts, active workflows run through Quorlyth’s server automation worker/)
  assert.match(runtime, /app\.backend\?\.auth\.mode === 'supabase' \|\| !store \|\| !userId/)
  assert.match(worker, /verify_automation_worker_token/)
  assert.match(worker, /claim_automation_events/)
  assert.match(migration, /private\.automation_event_queue/)
  assert.match(migration, /cron\.schedule\(\s*'quorlyth-automation-worker'/)
})

test('automation setup explains the describe-review-activate journey before the technical canvas', async () => {
  const [automations, styles] = await Promise.all([
    source('src/screens/Automations.tsx'),
    source('src/styles/automation-ai.css'),
  ])
  assert.match(automations, /Three steps\. No canvas knowledge needed\./)
  assert.match(automations, /Describe/)
  assert.match(automations, /Review/)
  assert.match(automations, /Activate/)
  assert.match(automations, /Object\.entries\(TRIGGER_INFO\)/)
  assert.match(styles, /\.wa-plain-guide-steps/)
  assert.match(styles, /\.wa-connected-services-list/)
})

test('automation test labels distinguish immediate sample actions from future deadline events', async () => {
  const automations = await source('src/screens/Automations.tsx')
  assert.match(automations, /Run sample test/)
  assert.doesNotMatch(automations, /Run real test/)
  assert.match(automations, /Notify the workflow owner once an active project/)
  assert.match(automations, /\{\{event\.deadline\}\}/)
})

test('privileged pages have direct route-level gates, not just hidden navigation links', async () => {
  const [gate, queue, promote, growth, database, settings, app, nav] = await Promise.all([
    source('src/components/Gate.tsx'),
    source('src/screens/Queue.tsx'),
    source('src/screens/Promote.tsx'),
    source('src/screens/Growth.tsx'),
    source('src/screens/Database.tsx'),
    source('src/screens/Settings.tsx'),
    source('src/App.tsx'),
    source('src/components/Nav.tsx'),
  ])

  assert.match(gate, /if \(!me && !demo\)/)
  assert.match(gate, /platformOwnerOnly && \(!platformOwner \|\| demo\)/)
  assert.match(gate, /platformAdminOnly && !app\.platformAdmin/)
  assert.match(gate, /owner && !isOwner && !isCommunityOwner && !demo/)
  assert.match(queue, /return <Gate owner>/)
  assert.match(promote, /return <Gate owner>/)
  assert.match(growth, /return <Gate platformAdminOnly>/)
  assert.match(database, /return <Gate platformOwnerOnly>/)
  assert.match(settings, /a\.platformAdmin \? \['Space'/)
  assert.match(app, /<Route path="\/queue" element=\{<Queue \/>\} \/>/)
  assert.match(app, /<Route path="\/database" element=\{<Database \/>\} \/>/)
  assert.match(nav, /return \['\/', '\/architecture', '\/demo', '\/signin', '\/access'\]\.includes\(i\.path\)/)
})

test('community, profile, and messaging views respect membership and privacy boundaries', async () => {
  const [communities, profile, messages, securityTests] = await Promise.all([
    source('src/screens/Communities.tsx'),
    source('src/screens/Me.tsx'),
    source('src/screens/Messages.tsx'),
    source('server/security.test.mjs'),
  ])

  assert.match(communities, /c\.vis !== 'unlisted' \|\| a\.canManageCommunity\(c\.id\) \|\| a\.joined\(c\.id\)/)
  assert.match(communities, /mayViewMembers = !!a\.me && \(a\.canManageCommunity\(cid\) \|\| a\.joined\(cid\)\)/)
  assert.match(profile, /profileVisibility === 'private' && id !== a\.me\?\.id/)
  assert.match(profile, /c\.vis !== 'unlisted'/)
  assert.match(messages, /if \(!meId\) \{/)
  assert.match(messages, /c\.members\.includes\(meId\)/)
  assert.match(securityTests, /members see idea outcomes but not creator-only score\/rationale or unlisted communities/)
  assert.match(securityTests, /chat calls bind both parties and ICE signals to the real conversation/)
  assert.match(securityTests, /anonymous users can discover listed ideas but cannot write shared records/)
})
