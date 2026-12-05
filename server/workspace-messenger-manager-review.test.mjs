import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const standalone = source('../src/screens/StandaloneWorkspaces.tsx')
const collaboration = source('../src/screens/Collaborations.tsx')
const composer = source('../src/components/ChatMedia.tsx')
const thread = source('../src/components/DiscussionThread.tsx')
const preview = source('../src/components/EvidencePreview.tsx')
const backend = source('../src/backend.ts')
const types = source('../src/lib/types.ts')
const workspaceCss = source('../src/styles/standalone-workspaces.css')
const mediaCss = source('../src/styles/chat-media.css')
const threadCss = source('../src/styles/discussion-thread.css')
const managerMigration = source('../supabase/migrations/20261128202659_standalone_discussion_polls_manager_track_and_evidence_review.sql')
const checklistMigration = source('../supabase/migrations/20261128203400_harden_standalone_evidence_checklist_authority.sql')

test('human evidence review uses the dedicated permission-checked Supabase action', () => {
  assert.match(standalone, /reviewStandaloneEvidence\(/)
  assert.match(backend, /sb\.rpc\('review_standalone_evidence'/)
  assert.match(managerMigration, /create or replace function public\.review_standalone_evidence/i)
  assert.match(managerMigration, /v_artifact->>'submittedBy' = v_uid/)
  assert.match(managerMigration, /can_manage_standalone_project/)
  assert.match(managerMigration, /reviewedByType','human'/)
  assert.match(managerMigration, /reviewSource','human'/)
  assert.match(standalone, /cannot review your own evidence/i)
})

test('approval is bound to the full task brief checklist, not client-invented ticks', () => {
  assert.match(checklistMigration, /standalone_review_criteria\(p_task jsonb\)/)
  assert.match(checklistMigration, /jsonb_array_length\(v_checklist\) <> cardinality\(v_expected\)/)
  assert.match(checklistMigration, /v_item->>'criterion' is distinct from v_expected\[v_index\]/)
  assert.match(checklistMigration, /v_item->>'confirmed' is distinct from 'true'/)
  assert.match(standalone, /reviewChecklist/)
})

test('manager access is earned through three approved assigned deliveries and owner review', () => {
  assert.match(managerMigration, /count\(distinct task\.data->>'id'\)/)
  assert.match(managerMigration, /artifact\.data->>'reviewSource' = 'human'/)
  assert.match(managerMigration, /artifact\.data->>'reviewedByType' = 'human'/)
  assert.match(managerMigration, /v_count < 3/)
  assert.match(managerMigration, /Only the active project owner can approve a manager promotion/)
  assert.match(managerMigration, /Manager access must be earned through approved project work/)
  assert.match(backend, /sb\.rpc\('request_standalone_manager_promotion'/)
  assert.match(backend, /sb\.rpc\('review_standalone_manager_promotion'/)
  assert.match(standalone, /Apply for manager review/)
  assert.match(standalone, /Approve promotion/)
  assert.doesNotMatch(standalone, /<option value="manager">/)
  assert.match(workspaceCss, /\.sw-manager-track/)
})

test('team discussion can create polls and members can vote or change their vote', () => {
  assert.match(standalone, /pollComposerOpen/)
  assert.match(standalone, /pollOptions\.length<6/)
  assert.match(standalone, /allowMultiple: pollAllowMultiple/)
  assert.match(standalone, /voteOnPoll\(/)
  assert.match(thread, /DiscussionPollCard/)
  assert.match(thread, /Update vote/)
  assert.match(managerMigration, /standalonePollVotes/)
  assert.match(managerMigration, /valid_standalone_poll_vote/)
  assert.match(managerMigration, /docs_update_standalone_poll_votes/)
  assert.match(threadCss, /qth-discussion-poll/)
})

test('uploads are previewed in the composer and accept optional per-file captions', () => {
  assert.match(composer, /PendingFilePreview/)
  assert.match(composer, /URL\.createObjectURL\(file\)/)
  assert.match(composer, /<EvidencePreview url=\{url\} name=\{file\.name\} mimeType=\{file\.type\} compact/)
  assert.match(composer, /Optional context for your team/)
  assert.match(types, /caption\?: string/)
  assert.match(standalone, /const caption = index < commentFiles\.length \? \(commentFileCaptions\[index\] \|\| ''\)/)
  assert.match(collaboration, /const caption = index < replyFiles\.length \? \(replyFileCaptions\[index\] \|\| ''\)/)
  assert.match(composer, /function ChatAttachmentMediaGallery/)
  assert.match(composer, /function attachmentPreviewKind/)
  assert.match(composer, /ql-evidence-viewer ql-media-gallery-viewer/)
  assert.match(composer, /aria-label="Previous attachment"/)
  assert.match(composer, /aria-label="Next attachment"/)
  assert.match(preview, /Local file preview/)
})

test('composer hides internal attachment limits and keyboard instructions', () => {
  assert.doesNotMatch(composer, /chat-media-limit/)
  assert.match(mediaCss, /\.chat-media-limit\{display:none!important\}/)
  assert.doesNotMatch(standalone, /Enter to send <i>·<\/i> Shift \+ Enter/)
})

test('discussion is docked low-right when minimized, and replies use the message icon', () => {
  assert.match(standalone, /discussionMode === 'minimized' \? ' is-minimized'/)
  assert.match(standalone, /bottom: discussionMode === 'expanded' \? 'auto' : '16px'/)
  assert.match(workspaceCss, /\.sw-team-discussion\.is-minimized/)
  assert.match(thread, /message-square/)
})

test('both standalone and idea-bound discussion screens use staged captions in the shared composer', () => {
  assert.match(standalone, /ChatMediaComposer key=\{id\} files=\{commentFiles\}[^>]+captions=\{commentFileCaptions\}/)
  assert.match(collaboration, /ChatMediaComposer files=\{replyFiles\}[^>]+captions=\{replyFileCaptions\}/)
  assert.match(thread, /ChatAttachmentList attachments=\{comment\.attachments\}/)
})
