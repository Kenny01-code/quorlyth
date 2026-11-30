import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('automation API credentials are stored in Vault and never exposed to browser-readable tables', async () => {
  const [migration, edge, helper, component] = await Promise.all([
    source('supabase/migrations/20261130100000_automation_connections_and_team_messaging.sql'),
    source('supabase/functions/automation-connections/index.ts'),
    source('src/lib/automationConnections.ts'),
    source('src/components/AutomationConnections.tsx'),
  ])

  assert.match(migration, /private\.automation_api_connections/)
  assert.match(migration, /vault\.create_secret/)
  assert.match(migration, /vault\.decrypted_secrets/)
  assert.match(migration, /revoke all on function public\.get_automation_api_connection/)
  assert.match(migration, /grant execute on function public\.get_automation_api_connection\(uuid,uuid\) to service_role/)
  assert.match(edge, /await userClient\.auth\.getUser\(\)/)
  assert.match(edge, /get_automation_api_connection/)
  assert.match(edge, /redirect:\s*"error"/)
  assert.match(edge, /Deno\.resolveDns\(host,"A"\)/)
  assert.match(edge, /isPublicIpAddress\(address\)/)
  assert.match(edge, /AbortController/)
  assert.match(helper, /Authorization: 'Bearer ' \+ token/)
  assert.doesNotMatch(helper, /SUPABASE_SERVICE_ROLE_KEY/)
  assert.match(component, /type="password"/)
  assert.match(component, /readOnly=\{!!serviceChoice && serviceChoice !== "custom"\}/)
})

test('workflow builder exposes user-friendly saved app and bulk team-message actions', async () => {
  const [automation, canvas, library, connections] = await Promise.all([
    source('src/screens/Automations.tsx'),
    source('src/components/WorkflowCanvas.tsx'),
    source('src/lib/automation.ts'),
    source('src/components/AutomationConnections.tsx'),
  ])

  assert.match(automation, /<AutomationConnections onChange=\{setApiConnections\} \/>/)
  assert.match(automation, /connected_api_services/)
  assert.match(automation, /automationConnectionRequest/)
  assert.match(canvas, /selected\.action\.type === 'http_request'/)
  assert.match(canvas, /selected\.action\.type === 'send_team_message'/)
  assert.match(canvas, /Announcement to send/)
  assert.match(canvas, /not as a post in the live group-chat transcript/)
  assert.match(canvas, /apiConnections\.map/)
  assert.match(library, /'http_request' \| 'send_team_message'/)
  assert.match(library, /onHttpRequest/)
  assert.match(library, /onSendTeamMessage/)
  assert.match(connections, /WhatsApp Business/)
  assert.match(connections, /Slack/)
  assert.match(connections, /Discord bot/)
  assert.match(connections, /GitHub/)
  assert.match(connections, /Airtable/)
})

test('background worker executes connected API and project messages with server-side controls', async () => {
  const [worker, migration] = await Promise.all([
    source('supabase/functions/automation-worker/index.ts'),
    source('supabase/migrations/20261130100000_automation_connections_and_team_messaging.sql'),
  ])

  assert.match(worker, /get_automation_api_connection/)
  assert.match(worker, /Idempotency-Key/)
  assert.match(worker, /redirect:\s*"error"/)
  assert.match(worker, /Deno\.resolveDns\(host,"A"\)/)
  assert.match(worker, /isPublicIpAddress\(address\)/)
  assert.match(worker, /AbortController/)
  assert.match(worker, /send_automation_project_message/)
  assert.match(worker, /runConnectedApiRequest/)
  assert.match(worker, /runTeamMessage/)
  assert.match(worker, /apiNodes\.length > 10/)
  assert.match(worker, /teamMessageNodes\.length > 5/)
  assert.match(migration, /member\.data->>'status' = 'active'/)
  assert.match(migration, /v_recipient/)
  assert.match(migration, /limit 250/)
  assert.match(migration, /revoke all on function public\.send_automation_project_message/)
  assert.match(migration, /grant execute on function public\.send_automation_project_message\(uuid,text,text,text,text,uuid\[\]\) to service_role/)
})

test('worker expands workflow placeholders inside API requests', async () => {
  const worker = await source('supabase/functions/automation-worker/index.ts')
  assert.match(worker, /replace\(\/\\\{\\\{\\s\*\(\[a-zA-Z\.\]\+\)\\s\*\\\}\\\}\/g/)
  assert.match(worker, /"event\.title": String\(event\.payload\?\.title/)
  assert.match(worker, /"workflow\.name": String\(workflow\.name/)
  assert.match(worker, /values\[key\] \?\? whole/)
})
