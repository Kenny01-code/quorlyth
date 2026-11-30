import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('project milestone cards and linked workspace tasks use true-black readable writeups', async () => {
  const [board, workspace, milestoneStyles, workspaceStyles] = await Promise.all([
    source('src/components/MilestoneBoard.tsx'),
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/styles/precision-contrast-polish.css'),
    source('src/styles/standalone-workspaces.css'),
  ])

  for (const copy of [
    'Definition of done',
    'Work and evidence live in the workspace',
    'Edit details',
    'Mark blocked',
    'Delete milestone',
    'Assign to teammates',
  ]) {
    assert.ok(board.includes(copy), 'Missing project milestone copy: ' + copy)
  }

  for (const copy of [
    'IN PROGRESS',
    'Linked milestone:',
    'Definition of done',
    'No deadline',
    'evidence item',
    'Assign to teammates',
  ]) {
    assert.ok(workspace.includes(copy), 'Missing linked workspace task copy: ' + copy)
  }

  assert.match(milestoneStyles, /\.ql-milestone-card__body[\s\S]*?background: linear-gradient\(145deg, #F8F3EA 0%, #EFE5D6 100%\)/)
  assert.match(milestoneStyles, /\.ql-milestone-description[\s\S]*?color: #080807 !important/)
  assert.match(milestoneStyles, /\.ql-acceptance p[\s\S]*?color: #080807 !important/)
  assert.match(milestoneStyles, /\.ql-workspace-evidence-notice__copy p[\s\S]*?color: #080807 !important/)
  assert.match(milestoneStyles, /\.ql-milestone-actions \.ql-quiet-action[\s\S]*?color: #080807 !important/)
  assert.match(workspaceStyles, /#root \.sw-task__description[\s\S]*?color: #080807 !important/)
  assert.match(workspaceStyles, /#root \.sw-criteria p[\s\S]*?color: #080807 !important/)
  assert.match(workspaceStyles, /#root \.sw-task__meta > span[\s\S]*?color: #080807 !important/)
})

test('assignee lists remain scrollable while their scrollbar chrome stays hidden', async () => {
  const [milestoneStyles, workspaceStyles, hiddenScrollbars, workspaceShell] = await Promise.all([
    source('src/styles/precision-contrast-polish.css'),
    source('src/styles/standalone-workspaces.css'),
    source('src/styles/hidden-scrollbars.css'),
    source('src/styles/workspace-shell.css'),
  ])

  assert.match(milestoneStyles, /\.ql-assignee-picker__list[\s\S]*?overflow-y: auto !important/)
  assert.match(workspaceStyles, /\.sw-assignee-picker__list[\s\S]*?overflow-y: auto !important/)
  assert.match(workspaceShell, /\.ql-assignee-picker__list\{[^}]*max-height:220px;overflow:auto/)
  assert.match(workspaceStyles, /\.sw-assignee-picker__list\{[^}]*max-height:220px;overflow:auto/)
  assert.match(hiddenScrollbars, /#root \*\s*\{[\s\S]*?scrollbar-width: none/)
  assert.match(hiddenScrollbars, /#root \*::-webkit-scrollbar\s*\{[\s\S]*?display: none/)
})

 
test('dark milestone cards use bright white outcome copy and visible orange timeline icons', async () => {
  const [styles, shared, board] = await Promise.all([
    source('src/styles/precision-contrast-polish.css'),
    source('src/styles/sitewide-contrast-contract.css'),
    source('src/components/MilestoneBoard.tsx'),
  ])
  const finalRule = styles.slice(styles.lastIndexOf('/* Final milestone contrast contract'))
  const sharedRule = shared.slice(shared.lastIndexOf('/* Final dark-canvas milestone contract'))
  assert.match(finalRule, /\.ql-eyebrow[\s\S]*?color:#FFF9F3!important/)
  assert.match(finalRule, /\.ql-milestone-card__title h4[\s\S]*?color:#FFFFFF!important/)
  assert.match(finalRule, /\.ql-milestone-description[\s\S]*?color:#E9E2D9!important/)
  assert.match(finalRule, /\.ql-status-chip[\s\S]*?color:#FFF9F3!important/)
  assert.match(finalRule, /\.ql-milestone-marker > span[\s\S]*?background:linear-gradient/)
  assert.match(finalRule, /\.ql-section-mark[\s\S]*?color:#F3A06E!important/)
  assert.match(sharedRule, /\.ql-milestone-card__title h4[\s\S]*?color:#FFFFFF!important/)
  assert.match(sharedRule, /\.ql-milestone-marker>span[\s\S]*?color:#FFF7F0!important/)
  assert.match(board, /Outcome \{String\(index \+ 1\)\.padStart\(2, '0'\)\}/)
  assert.match(board, /STATUS_LABEL\[milestone\.status\]/)
  assert.match(finalRule, /\.ql-acceptance :is\(strong,p,span,small\)[\s\S]*?color:#191512!important/)
  assert.match(finalRule, /\.ql-blocker-note :is\(strong,p,span\)[\s\S]*?color:#3A2118!important/)
})
