import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('workspace evidence keeps contributor-submitted provenance distinct from GitHub verification', async () => {
  const [screen, styles] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/styles/standalone-workspaces.css'),
  ])

  assert.match(screen, /Contributor-submitted evidence · not source-verified/)
  assert.match(screen, /is-contributor-submitted/)
  assert.match(screen, /artifact\.provider === 'github' \? 'check' : 'link'/)
  assert.match(screen, /GitHub API confirmed this source/)
  assert.match(styles, /\.sw-source-confirmation\.is-contributor-submitted/)
  assert.match(styles, /\.sw-source-confirmation__preview/)
})

test('an unavailable automatic alignment review is not presented as a zero score', async () => {
  const [screen, styles] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/styles/standalone-workspaces.css'),
  ])

  assert.match(screen, /Decision unavailable/)
  assert.match(screen, /artifact\.aiReview\.status === 'unavailable' \? 'Not scored'/)
  assert.match(screen, /GAPS TO CHECK/)
  assert.match(screen, /SUGGESTED NEXT ACTIONS/)
  assert.match(screen, /artifact\.aiReview\.scopeNote/)
  assert.match(screen, /An authorised workspace manager can review the deliverable and make the decision while the AI service is unavailable\./)
  assert.match(styles, /\.sw-ai-evidence-review__result\.status-unavailable/)
  assert.match(styles, /\.sw-ai-evidence-review__scope/)
})

test('the website submission preview remains in Quorlyth with clear, responsive reviewer styling', async () => {
  const [screen, preview, styles] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/components/EvidencePreview.tsx'),
    source('src/styles/standalone-workspaces.css'),
  ])

  assert.match(screen, /<EvidencePreview url=\{artifact\.url\}/)
  assert.match(preview, /Website preview stays inside Quorlyth/)
  assert.match(preview, /Preview in Quorlyth/)
  assert.match(styles, /\.sw-artifact \.ql-evidence-preview/)
  assert.match(styles, /\.sw-artifact \.ql-evidence-preview__open/)
  assert.match(styles, /@media\(max-width:620px\)/)
})

test('Quorlyth AI is the final evidence decision-maker, with a manager override path', async () => {
  const [screen, edge] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('supabase/functions/standalone-github/index.ts'),
  ])

  assert.match(screen, /review_evidence_ai/)
  assert.match(screen, /FINAL AI DECISION/)
  assert.match(screen, /artifact\.aiReview\.decision === 'approved' \? 'AI approved'/)
  assert.match(screen, /reviewSource: 'human'/)
  assert.match(screen, /artifact\.reviewSource === 'quorlyth_ai' \? 'Manager override'/)
  assert.match(screen, /decision === 'approved'/)
  assert.match(screen, /decision === 'changes_requested'/)

  const start = edge.indexOf('if (action === "review_evidence_ai")')
  const end = edge.indexOf('if (action === "save_ai_review")')
  assert.ok(start >= 0 && end > start, 'The server-side AI decision action must exist before the legacy pre-review action.')
  const finalAction = edge.slice(start, end)
  assert.match(finalAction, /fetch\(aiEndpoint/)
  assert.match(finalAction, /reviewedBy: "quorlyth-ai"/)
  assert.match(finalAction, /reviewSource: "quorlyth_ai"/)
  assert.match(finalAction, /status: decision/)
  assert.doesNotMatch(finalAction, /body\.aiReview/, 'The server must generate the verdict itself, not trust a browser-supplied decision.')
})


test('evidence viewer is a centered document-level modal with focus management and a blurred backdrop', async () => {
  const [preview, styles] = await Promise.all([
    source('src/components/EvidencePreview.tsx'),
    source('src/styles/evidence-preview.css'),
  ])

  assert.match(preview, /import \{ createPortal \} from 'react-dom'/)
  assert.match(preview, /viewerPanelRef = useRef/)
  assert.match(preview, /viewerCloseRef = useRef/)
  assert.match(preview, /viewerOpenerRef = useRef/)
  assert.match(preview, /createPortal\([\s\S]*?document\.body/)
  assert.match(preview, /tabIndex=\{-1\}/)
  assert.match(preview, /event\.key === 'Escape'[\s\S]*?setViewerOpen\(false\)/)
  assert.match(preview, /event\.key !== 'Tab'/)
  assert.match(preview, /document\.body\.style\.overflow = 'hidden'/)
  assert.match(preview, /document\.documentElement\.style\.overflow = 'hidden'/)
  assert.match(preview, /viewerOpenerRef\.current\.focus\(\)/)
  assert.match(styles, /\.ql-evidence-viewer[\s\S]*?z-index:\s*2147483000 !important/)
  assert.match(styles, /backdrop-filter:\s*blur\(24px\) saturate\(130%\)/)
  assert.match(styles, /\.ql-evidence-viewer__panel[\s\S]*?height:\s*min\(880px, calc\(100dvh - 48px\)\)/)
  assert.match(styles, /\.ql-evidence-viewer__image[\s\S]*?object-fit:\s*contain/)
})

test('evidence viewer keeps the preview action connected to the opener for focus restoration', async () => {
  const preview = await source('src/components/EvidencePreview.tsx')
  assert.equal((preview.match(/viewerOpenerRef\.current = event\.currentTarget/g) || []).length, 2)
  assert.match(preview, /ref=\{viewerPanelRef\}[^>]*role="dialog"[^>]*aria-modal="true"/)
  assert.match(preview, /ref=\{viewerCloseRef\} type="button" className="ql-evidence-viewer__close"/)
  assert.match(preview, /aria-label="Close evidence preview"/)
})



test('human evidence review is guided by task criteria and records each checked requirement', async () => {
  const screen = await source('src/screens/StandaloneWorkspaces.tsx')
  const styles = await source('src/styles/standalone-workspaces.css')
  assert.ok(screen.includes('function reviewCriteriaForTask(task?: WorkspaceTask)'))
  assert.ok(screen.includes('const reviewCriteria=reviewCriteriaForTask(artifactTask)'))
  assert.ok(screen.includes('sw-guided-review__criteria'))
  assert.ok(screen.includes('Tick each item only after checking the submitted evidence'))
  assert.ok(screen.includes('reviewChecklistDrafts'))
  assert.ok(screen.includes('reviewChecklist, reviewedAt: now'))
  assert.ok(screen.includes('Confirm each requirement against the submitted evidence before approving'))
  assert.ok(screen.includes("disabled={busy==='review-'+artifact.id||!allCriteriaConfirmed}"))
  assert.ok(screen.includes('submittedBy===a.me?.id'))
  assert.ok(screen.includes('another active project manager to inspect it and make the independent decision'))
  assert.match(styles, /\.sw-guided-review__criterion\.is-confirmed/)
  assert.match(styles, /\.sw-guided-review__rule/)
})

test('requesting changes requires useful feedback and approving requires every criterion to be checked', async () => {
  const screen = await source('src/screens/StandaloneWorkspaces.tsx')
  assert.match(screen, /status === 'approved' && \(!criteria\.length \|\| reviewChecklist\.some\(item => !item\.confirmed\)\)/)
  assert.match(screen, /status === 'changes_requested' && note\.length < 4/)
  assert.ok(screen.includes('status, reviewNote: note, reviewChecklist, reviewedAt: now'))
})


test('evidence register uses opaque review surfaces and readable foregrounds', async () => {
  const styles = await source('src/styles/standalone-workspaces.css')
  assert.match(styles, /Reviewer contrast: solid obsidian cards/)
  assert.match(styles, /#root \.sw-evidence-register \.sw-artifact \{[\s\S]*?background:#171615!important/)
  assert.match(styles, /\.sw-ai-evidence-review__summary[\s\S]*?color:#FFF9F2!important;[\s\S]*?background:#302E2C!important/)
  assert.match(styles, /\.sw-ai-evidence-review__group--gaps \{background:#292725!important/)
  assert.match(styles, /\.sw-source-confirmation \{[\s\S]*?color:#F0E8DE!important;[\s\S]*?background:#292725!important/)
})
