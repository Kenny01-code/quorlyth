import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('workflow trigger catalogue matches live database events and normalizes AI trigger labels', async () => {
  const [library, screen, bot, worker, migration] = await Promise.all([
    source('src/lib/automation.ts'),
    source('src/screens/Automations.tsx'),
    source('src/bot/QuorlythBot.tsx'),
    source('supabase/functions/automation-worker/index.ts'),
    source('supabase/migrations/20261202153000_automation_trigger_catalogue_and_claim_role.sql'),
  ])
  assert.match(library, /'task\.updated'/)
  assert.match(library, /'workspace\.updated'/)
  assert.match(library, /normalizeWorkflowTrigger/)
  assert.match(library, /When a workspace task is updated/)
  assert.match(library, /When a workspace is updated/)
  assert.match(screen, /normalizeWorkflowTrigger\(spec\.trigger, userRequest\)/)
  assert.match(screen, /tier: 'smart'/)
  assert.match(screen, /exact canonical ID copied from supported_triggers/)
  assert.match(bot, /When a task is updated/)
  assert.match(bot, /When a workspace is updated/)
  assert.match(worker, /item\.workflow\.trigger === normalizedEvent\.trigger_type/)
  assert.match(migration, /task\.updated/)
  assert.match(migration, /workspace\.updated/)
})

test('automation connection RPCs are permissioned to service_role and diagnostics do not print credentials', async () => {
  const [migration, edge] = await Promise.all([
    source('supabase/migrations/20261202153000_automation_trigger_catalogue_and_claim_role.sql'),
    source('supabase/functions/automation-connections/index.ts'),
  ])
  assert.match(migration, /private\.automation_jwt_role/)
  assert.match(migration, /grant execute on function public\.list_automation_api_connections\(uuid\) to service_role/)
  assert.match(migration, /request\.jwt\.claims/)
  assert.match(edge, /Automation API connection list RPC failed/)
  assert.match(edge, /apiResult\.error\.code/)
  assert.doesNotMatch(edge, /apiResult\.error\.details[^\n]*secret/i)
})
