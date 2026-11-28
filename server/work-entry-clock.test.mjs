import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')
const work = source('../src/screens/Work.tsx')
const app = source('../src/App.tsx')
const projects = source('../src/screens/StandaloneWorkspaces.tsx')
const evidencePreview = source('../src/components/EvidencePreview.tsx')
const clock = source('../src/components/SignInClock.tsx')
const clockStyles = source('../src/styles/signin-clock.css')

test('independent projects are the default Work destination', () => {
  const myProjects = work.indexOf("{ id: 'workspaces', label: 'My projects'")
  const communityProjects = work.indexOf("{ id: 'projects', label: 'Community projects'")
  assert.ok(myProjects >= 0, 'My projects should be a first-class Work destination')
  assert.ok(communityProjects > myProjects, 'Community projects should remain available separately')
  assert.match(work, /\? requested as WorkView : 'workspaces'/, 'Work should open on My projects by default')
  assert.match(work, /active === 'projects' \? <Projects \/> : active === 'workspaces' \? <StandaloneWorkspaceList \/>/)
})

test('creating an independent project provisions its delivery workspace as one connected flow', () => {
  assert.match(projects, /Create project/)
  assert.match(projects, /Quorlyth creates its private delivery workspace at the same time/)
  assert.match(projects, /invite collaborators, add tasks and connect GitHub next/)
  assert.match(projects, /<Head kicker="Project" title=\{project\.title\}/)
  assert.match(projects, /Project settings/)
})

test('sign-in clock starts as soon as it becomes visible instead of waiting for idle time', () => {
  assert.doesNotMatch(clock, /requestIdleCallback/)
  assert.match(clock, /window\.requestAnimationFrame\(\(\) =>/)
  assert.match(clock, /mountSignInClock\(surface, dialElement\)/)
  assert.match(clock, /setReady\(true\)/)
})

test('the CSS fallback dial has applied minute and hour markers before the 3D scene mounts', () => {
  assert.match(clock, /q-signin-clock__fallback-tick/)
  assert.match(clock, /index % 5 === 0/)
  assert.match(clockStyles, /q-signin-clock__fallback-tick\.is-hour/)
  assert.match(clockStyles, /transition: opacity 200ms ease/)
})

test('legacy Projects links open the new My projects destination', () => {
  assert.ok(
    app.includes('<Route path="/projects" element={<Navigate to="/work?view=workspaces" replace />} />'),
    'The old Projects URL should lead to the independent project list'
  )
})

test('starting a task opens its focused execution stage instead of leaving the user on the task list', () => {
  assert.match(projects, /openTaskExecution\(task\)/)
  assert.match(projects, /\?task=' \+ encodeURIComponent\(task\.id\) \+ '&stage=execution/)
  assert.match(projects, /YOUR NEXT STAGE/)
  assert.match(projects, /What needs to be delivered/)
  assert.match(projects, /Definition of done/)
  assert.match(projects, /Submit deliverable for review/)
  assert.match(projects, /Continue task/)
})

test('the settings task can open project settings and return to its execution stage', () => {
  assert.match(projects, /Open project settings/)
  assert.match(projects, /section=settings/)
  assert.match(projects, /Return to task/)
  assert.match(projects, /id="sw-project-settings"/)
})

test('task evidence stays attached to the active task and reuses the existing review flow', () => {
  assert.match(projects, /setArtifactTask\(task\.id\)/)
  assert.match(projects, /setTab\('evidence'\)/)
  assert.match(projects, /executionTaskArtifacts/)
  assert.match(projects, /Complete tasks only after their evidence is reviewed/)
})

test('private evidence files can be previewed before submission and remain previewable after upload', () => {
  assert.match(projects, /artifactFilePreviews/)
  assert.match(projects, /URL\.createObjectURL\(file\)/)
  assert.match(projects, /URL\.revokeObjectURL\(preview\.url\)/)
  assert.match(projects, /<EvidencePreview url=\{url\} name=\{file\.name\} mimeType=\{file\.type\}/)
  assert.match(projects, /WorkspaceEvidenceAttachment key=\{attachment\.path\}/)
  assert.match(projects, /getWorkFileUrl\(attachment\.path\)/)
  assert.match(evidencePreview, /parsed\.protocol === 'blob:'/)
  assert.match(evidencePreview, /Local file preview/)
})

test('private evidence picker resets its native file input so the same file can be selected again', () => {
  assert.match(projects, /e\.currentTarget\.value='';setArtifactFiles\(files\)/)
  assert.match(projects, /if \(artifactType === 'file' \? artifactFiles\.length === 0/)
})

test('guided reviewers get a plain-language review process and evidence-specific inspection guidance', () => {
  assert.match(projects, /You are checking whether the required result was delivered, not how advanced the contributor is/)
  assert.match(projects, /reviewEvidenceGuidance\(artifact\)/)
  assert.match(projects, /Open each attachment above/)
  assert.match(projects, /perform the exact scenario described by the task/)
  assert.match(projects, /Inspect the relevant changed files and test or build results/)
  assert.match(projects, /reviewCriterionHint\(criterion\)/)
  assert.match(projects, /when saving or persistence is part of the requirement/i)
})

test('review checklists preserve author criteria, survive refresh and cannot carry checks onto changed criteria', () => {
  assert.match(projects, /prefer explicit list items over guessed fragments/i)
  assert.match(projects, /artifact\.reviewChecklist\?\.find\(item => item\.criterion === criterion\)/)
  assert.match(projects, /draftMatchesCurrentCriteria/)
  assert.match(projects, /reviewChecklist, reviewedAt: now/)
  assert.match(projects, /Saved review checklist/)
})

test('human approval requires every review criterion while self-review remains blocked', () => {
  assert.match(projects, /status === 'approved' && \(!criteria\.length \|\| reviewChecklist\.some\(item => !item\.confirmed\)\)/)
  assert.match(projects, /artifact\.submittedBy!==a\.me\?\.id/)
  assert.match(projects, /cannot approve your own work/)
  assert.match(projects, /disabled=\{busy==='review-'\+artifact\.id\|\|!allCriteriaConfirmed\}/)
})
