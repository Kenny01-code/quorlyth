import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('automation set builder separates many workflows from long action chains', async () => {
  const library = await source('src/lib/automationBatch.ts')
  const screen = await source('src/screens/Automations.tsx')
  const review = await source('src/components/AutomationBatchReview.tsx')

  assert.match(library, /MAX_AUTOMATION_BATCH_WORKFLOWS = 12/)
  assert.match(library, /MAX_AUTOMATION_BATCH_ACTIONS = 100/)
  assert.match(library, /export function buildAutomationBatch\(specs: AIWorkflowSpec\[\]/)
  assert.match(screen, /Split distinct start events into separate workflows/)
  assert.match(library, /validateWorkflowGraph\(draft\)/)
  assert.match(library, /inferWorkflowTriggerFromRequest\(context\.request\)/)

  assert.match(screen, /async function buildAutomationSetWithAI\(\)/)
  assert.match(screen, /automations array/)
  assert.match(screen, /async function saveAutomationBatch\(\)/)
  assert.match(screen, /status: 'draft'/)
  assert.match(screen, /Build automation set/)

  assert.match(review, /One request\. \{workflows\.length\} workflows\./)
  assert.match(review, /Save all as drafts/)
  assert.match(review, /onClick=\{\(\) => onEdit\(workflow\)\}/)
})

test('automation set creation does not auto-activate or invent external endpoints', async () => {
  const library = await source('src/lib/automationBatch.ts')
  const screen = await source('src/screens/Automations.tsx')

  assert.match(library, /context\.request\.includes\(url\)/)
  assert.match(library, /Choose an exact connected social account/)
  assert.match(library, /Choose an exact saved API-key connection/)
  assert.match(library, /exact Slack channel name in your description/)
  assert.match(library, /every email recipient in your description/)
  assert.match(library, /exact Linear issue identifier in your description/)
  assert.match(library, /const path = String\(raw\.httpPath \|\| ''\)\.trim\(\)/)
  assert.match(library, /exact API path in your description/)
  assert.match(library, /A manual workflow can only be created/)
  assert.match(screen, /All external actions must remain drafts/)
  assert.match(screen, /status: 'draft'/)
})
