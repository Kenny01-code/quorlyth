import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const projects = source('../src/screens/Projects.tsx')
const provider = source('../src/data/AppProvider.tsx')
const types = source('../src/lib/types.ts')
const workspace = source('../src/screens/StandaloneWorkspaces.tsx')

test('community projects have a distinct, editable, persisted name', () => {
  assert.match(types, /interface Project \{[^}]*title\?: string/)
  assert.match(projects, /<span>Project name<\/span>/)
  assert.match(projects, /updateProject\(project\.id, \{ title: projectTitle\.trim\(\)/)
  assert.match(provider, /title: cleanTitle/)
  assert.match(provider, /patch\.title\.trim\(\)/)
})

test('project setup follows project, connected workspace, collaborators, then execution', () => {
  const createForm = projects.indexOf('<span>Project name</span>')
  const connection = projects.indexOf('<section className="ql-linked-workspace"')
  const collaborators = projects.indexOf('<section className="ql-project-collaborators"')
  const execution = projects.indexOf('<MilestoneBoard')
  assert.ok(createForm >= 0, 'project name field should exist')
  assert.ok(connection > createForm, 'workspace connection should follow project creation')
  assert.ok(collaborators > connection, 'collaborator setup should follow workspace connection')
  assert.ok(execution > collaborators, 'milestone execution should follow collaborator setup')
  assert.match(projects, /Create connected workspace/)
  assert.match(projects, /Review applications/)
  assert.match(projects, /Manage workspace team/)
})

test('collaborator access still requires an approved invite or application', () => {
  assert.match(projects, /acceptedCollaborators/)
  assert.match(projects, /pendingCollaborators/)
  assert.match(workspace, /status: 'invited'/)
  assert.match(workspace, /They can accept it from the workspace/)
})
