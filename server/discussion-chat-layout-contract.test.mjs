import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('Workspace Team Discussion opts into chat while Idea Discussion retains the original thread renderer', async () => {
  const [workspace, idea, thread] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/screens/IdeaPage.tsx'),
    source('src/components/DiscussionThread.tsx'),
  ])
  assert.match(workspace, /<DiscussionThread\s+layout="chat"/)
  assert.match(idea, /<DiscussionThread comments=\{comments\}/)
  assert.doesNotMatch(idea, /layout="chat"/)
  assert.match(thread, /layout = 'thread'/)
  assert.match(thread, /if \(layout === 'chat'\)/)
  assert.match(thread, /qth-discussion-thread" aria-label="Discussion messages"/)
  assert.match(thread, /qth-discussion-thread--chat" role="log"/)
})

test('Workspace chat places received messages left and the current user messages right', async () => {
  const [thread, css] = await Promise.all([
    source('src/components/DiscussionThread.tsx'),
    source('src/styles/discussion-thread.css'),
  ])
  assert.match(thread, /comment\.authorId === currentUserId/)
  assert.match(thread, /' is-mine' : ' is-other'/)
  assert.match(css, /\.qth-chat-message\.is-other \.qth-chat-message__row\s*\{\s*justify-content:flex-start/)
  assert.match(css, /\.qth-chat-message\.is-mine \.qth-chat-message__row\s*\{\s*justify-content:flex-end/)
  assert.match(css, /linear-gradient\(135deg,#E98F5D 0%,#D46B42 48%,#B44D2D 100%\)/)
})

test('Private Messages has explicit two-sided message alignment and sent confirmation', async () => {
  const [screen, css] = await Promise.all([
    source('src/screens/Messages.tsx'),
    source('src/styles/messages.css'),
  ])
  assert.match(screen, /m\.senderId === meId/)
  assert.match(screen, /chat-bubble-footer/)
  assert.match(screen, /chat-message-status/)
  assert.match(css, /\.chat-thread-body > \.chat-message-row:not\(\.mine\) \.chat-message-line\s*\{[\s\S]*?justify-content:flex-start!important/)
  assert.match(css, /\.chat-thread-body > \.chat-message-row\.mine \.chat-message-line\s*\{[\s\S]*?justify-content:flex-end!important/)
  assert.match(css, /linear-gradient\(135deg,#E98F5D 0%,#D46B42 48%,#B44D2D 100%\)!important/)
})

test('Workspace discussion posts appear immediately and only gain sent state after the write succeeds', async () => {
  const [workspace, thread] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/components/DiscussionThread.tsx'),
  ])
  assert.match(workspace, /deliveryState\?: 'sending' \| 'sent'/)
  assert.match(workspace, /setOptimisticComments\(current => \[\.\.\.current\.filter\(item => item\.id !== commentId\), \{ \.\.\.comment, deliveryState: 'sending' \}\]\)/)
  assert.match(workspace, /await a\.backend!\.store\.create\('standaloneComments\/' \+ commentId, comment\)[\s\S]*?deliveryState: 'sent'/)
  assert.match(workspace, /setOptimisticComments\(current => current\.filter\(item => item\.id !== commentId\)\)/)
  assert.match(thread, /comment\.deliveryState === 'sending' \? 'Sending…' : '✓ Sent'/)
})

test('Both messaging surfaces track incoming messages while preserving scrollback', async () => {
  const [messages, workspace] = await Promise.all([
    source('src/screens/Messages.tsx'),
    source('src/screens/StandaloneWorkspaces.tsx'),
  ])
  assert.ok(messages.includes("store.subscribe('messages'"))
  assert.ok(messages.includes('observedMessages = useRef'))
  assert.ok(messages.includes('tracker.ids.has(message.id)'))
  assert.ok(messages.includes('newMessagesCount > 0'))
  assert.ok(messages.includes('chat-new-messages-button'))
  assert.ok(messages.includes('shouldStickToBottom.current = nearBottom'))
  assert.ok(workspace.includes('observedDiscussion = useRef'))
  assert.ok(workspace.includes('tracker.ids.has(comment.id)'))
  assert.ok(workspace.includes('newDiscussionMessageCount > 0'))
  assert.ok(workspace.includes('sw-discussion-jump'))
  assert.ok(workspace.includes('shouldStickToDiscussionBottom.current = nearBottom'))
})

test('Chat animations remain responsive and respect reduced-motion preferences without touching Idea Discussion styles', async () => {
  const [privateCss, discussionCss] = await Promise.all([
    source('src/styles/messages.css'),
    source('src/styles/discussion-thread.css'),
  ])
  assert.ok(privateCss.includes('@keyframes qPrivateMessageEnter'))
  assert.ok(privateCss.includes('@media(prefers-reduced-motion:reduce)'))
  assert.ok(privateCss.includes('chat-thread-body > .chat-message-row'))
  assert.ok(discussionCss.includes('@keyframes qthWorkspaceMessageEnter'))
  assert.ok(discussionCss.includes('@media(max-width:560px)'))
  assert.ok(discussionCss.includes('@media(prefers-reduced-motion:reduce)'))
  assert.ok(discussionCss.includes('.sw-team-discussion .qth-discussion-thread--chat'))
})

