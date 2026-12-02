import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('workflow planning accepts canonical IDs, trigger labels and common event aliases', async () => {
  const library = await source('src/lib/automation.ts')
  const builder = await source('src/screens/Automations.tsx')

  assert.match(library, /export function normalizeWorkflowTrigger\(value: unknown\): WorkflowTrigger \| null/)
  assert.match(library, /TRIGGER_TITLE_KEYS\.get\(key\) \|\| \(Object\.prototype\.hasOwnProperty\.call\(WORKFLOW_TRIGGER_ALIASES, key\)/)
  assert.match(library, /'new\.idea\.submitted': 'idea\.created'/)
  assert.match(library, /'task\.finished': 'task\.completed'/)
  assert.match(library, /'deliverable\.submitted': 'evidence\.submitted'/)
  assert.match(library, /'deadline\.arrived': 'deadline\.reached'/)
  assert.match(builder, /normalizeWorkflowTrigger\(spec\.trigger\)/)
  assert.match(builder, /inferWorkflowTriggerFromRequest\(userRequest\)/)
  assert.match(builder, /const chosenTrigger = aiFields\.includes\('trigger'\) \? resolvedTrigger as WorkflowTrigger : base\.trigger/)
  assert.match(builder, /Supported events are:/)
})

test('workflow planning does not silently invent or default unsupported triggers', async () => {
  const library = await source('src/lib/automation.ts')
  const builder = await source('src/screens/Automations.tsx')

  assert.ok(library.includes(String.raw`if (has(/\b(task|assigned task|workspace task)\b/))`))
  assert.match(library, /return null\n\}/)
  assert.match(builder, /normalizedCandidate === 'manual' && inferredTrigger !== 'manual' \? null : normalizedCandidate/)
  assert.match(builder, /Your workflow has not been changed/)
})
