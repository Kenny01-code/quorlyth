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
  assert.match(canvas, /apiConnections\.filter\(connection => connection\.provider === 'slack'/)
  assert.match(canvas, /apiConnections\.filter\(connection => connection\.provider === 'google'/)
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


test('Google, Slack and GitHub use provider OAuth and encrypted automation credentials', async () => {
  const [providerMigration, automationMigration, oauthUi, socialEdge, callback, connections, worker] = await Promise.all([
    source('supabase/migrations/20261130113000_native_oauth_google_slack_github.sql'),
    source('supabase/migrations/20261130120000_oauth_accounts_available_to_automations.sql'),
    source('src/components/SocialAccountsSettings.tsx'),
    source('supabase/functions/social-accounts/index.ts'),
    source('supabase/functions/social-oauth-callback/index.ts'),
    source('supabase/functions/automation-connections/index.ts'),
    source('supabase/functions/automation-worker/index.ts'),
  ])

  for (const provider of ['google','slack','github']) {
    assert.ok(providerMigration.includes("'" + provider + "'"))
    assert.ok(oauthUi.includes("id: '" + provider + "'"))
    assert.ok(socialEdge.includes(provider + ':'))
    const handlerName = provider === 'github' ? 'connectGitHub' : 'connect' + provider[0].toUpperCase() + provider.slice(1)
    assert.ok(callback.includes(handlerName))
  }
  assert.match(oauthUi, /Platform owner|OAuth App|Google Cloud OAuth app|Slack app/)
  assert.match(socialEdge, /access_type", "offline/)
  assert.match(connections, /list_social_connections/)
  assert.match(automationMigration, /vault\.decrypted_secrets/)
  assert.match(automationMigration, /social\.provider in \('google','slack','github'\)/)
  assert.match(worker, /get_social_automation_refresh_details/)
  assert.match(worker, /save_social_automation_refreshed_tokens/)
  assert.match(worker, /refreshOAuthAccessToken/)
  assert.match(worker, /oauth2\.googleapis\.com\/token/)
})


test('native Slack and Gmail message nodes use connected OAuth accounts and friendly message fields', async () => {
  const [canvas, automation, library, worker, edge] = await Promise.all([
    source('src/components/WorkflowCanvas.tsx'),
    source('src/screens/Automations.tsx'),
    source('src/lib/automation.ts'),
    source('supabase/functions/automation-worker/index.ts'),
    source('supabase/functions/automation-connections/index.ts'),
  ])

  assert.match(canvas, /Send a Slack message/)
  assert.match(canvas, /Send an email with Gmail/)
  assert.match(canvas, /Channel name/)
  assert.match(canvas, /Email subject/)
  assert.match(canvas, /Email message/)
  assert.match(canvas, /apiConnections\.filter\(connection => connection\.provider === 'slack'/)
  assert.match(canvas, /apiConnections\.filter\(connection => connection\.provider === 'google'/)
  assert.match(automation, /nativeAction: action\.nativeAction/)
  assert.match(automation, /nativeChannel: fillEvent/)
  assert.match(automation, /emailTo: fillEvent/)
  assert.match(library, /nativeAction\?: 'slack_message' \| 'gmail_email'/)
  assert.match(worker, /conversations\.list/)
  assert.match(worker, /chat\.postMessage/)
  assert.match(worker, /gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/send/)
  assert.match(worker, /recipients\.length > 20/)
  assert.match(edge, /conversations\.list/)
  assert.match(edge, /chat\.postMessage/)
  assert.match(edge, /gmail\.googleapis\.com\/gmail\/v1\/users\/me\/messages\/send/)
})
