import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('workspace team discussion opts into a chronological chat without changing Idea Discussion', async () => {
  const [thread, workspace, collaboration, ideaPage] = await Promise.all([
    source('src/components/DiscussionThread.tsx'),
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/screens/Collaborations.tsx'),
    source('src/screens/IdeaPage.tsx'),
  ])
  assert.ok(thread.includes("layout = 'thread'"))
  assert.ok(thread.includes("layout?: 'thread' | 'chat'"))
  assert.ok(thread.includes("layout === 'chat'"))
  assert.ok(thread.includes("[...comments].sort((first, second) => first.at - second.at"))
  assert.ok(thread.includes('comment.authorId === currentUserId'))
  assert.ok(thread.includes('qth-chat-message__reply-reference'))
  assert.ok(workspace.includes('layout="chat"'))
  assert.ok(workspace.includes("standaloneComments"))
  assert.ok(collaboration.includes('<DiscussionThread layout="chat"'))
  assert.ok(collaboration.includes('currentUserId={a.me?.id}'))
  assert.doesNotMatch(ideaPage, /layout=["']chat["']/)
  assert.ok(thread.includes('<div className="qth-discussion-thread" aria-label="Discussion messages">'))
})

test('workspace sender messages appear optimistically and reconcile with the realtime snapshot', async () => {
  const [workspace, thread] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/components/DiscussionThread.tsx'),
  ])
  assert.ok(workspace.includes('const [optimisticComments, setOptimisticComments]'))
  assert.ok(workspace.includes("deliveryState: 'sending'"))
  assert.ok(workspace.includes("deliveryState: 'sent'"))
  assert.ok(workspace.includes("await a.backend!.store.create('standaloneComments/' + commentId, comment)"))
  assert.ok(workspace.includes('persistedIds.has(comment.id)'))
  assert.ok(thread.includes("comment.deliveryState === 'sending' ? 'Sending…' : '✓ Sent'"))
})

test('private messages render the current user on the right and remote senders on the left', async () => {
  const [screen, css] = await Promise.all([
    source('src/screens/Messages.tsx'),
    source('src/styles/messages.css'),
  ])
  assert.ok(screen.includes('const mine = m.senderId === meId'))
  assert.ok(css.includes('.chat-page .chat-thread-body > .chat-message-row:not(.mine) .chat-message-line'))
  assert.ok(css.includes('justify-content:flex-start!important'))
  assert.ok(css.includes('.chat-page .chat-thread-body > .chat-message-row.mine .chat-message-line'))
  assert.ok(css.includes('justify-content:flex-end!important'))
  assert.ok(css.includes('.chat-page .chat-thread-body > .chat-message-row.mine .message-avatar-link'))
  assert.ok(css.includes('display:none!important'))
})

test('private messages are placed in the local thread after the server write succeeds', async () => {
  const screen = await source('src/screens/Messages.tsx')
  assert.ok(screen.includes("await store.set('messages/' + id"))
  assert.ok(screen.includes('setMessages(current => current.some(message => message.id === id)'))
  assert.ok(screen.includes('aria-label="Message sent"'))
  assert.ok(screen.includes('chat-message-status'))
})

test('private conversations preserve scrollback and notify readers about messages below', async () => {
  const [screen, css] = await Promise.all([
    source('src/screens/Messages.tsx'),
    source('src/styles/messages.css'),
  ])
  assert.ok(screen.includes('newMessagesCount'))
  assert.ok(screen.includes('scrollToLatestMessage'))
  assert.ok(screen.includes('if (nearBottom) setNewMessagesCount(0)'))
  assert.ok(css.includes('.chat-new-messages-button'))
})

test('workspace and collaboration discussions support safe scroll-follow and new-message jumps', async () => {
  const [workspace, collaboration, css] = await Promise.all([
    source('src/screens/StandaloneWorkspaces.tsx'),
    source('src/screens/Collaborations.tsx'),
    source('src/styles/discussion-thread.css'),
  ])
  assert.ok(workspace.includes('discussionViewport'))
  assert.ok(workspace.includes('newDiscussionMessageCount'))
  assert.ok(workspace.includes('jumpToLatestDiscussion'))
  assert.ok(collaboration.includes('discussionViewport'))
  assert.ok(collaboration.includes('newDiscussionMessageCount'))
  assert.ok(collaboration.includes('jumpToLatestDiscussion'))
  assert.ok(css.includes('.sw-discussion-jump'))
  assert.ok(css.includes('.ql-discussion-jump'))
})

test('message motion is responsive and respects reduced-motion preferences', async () => {
  const [messageCss, discussionCss] = await Promise.all([
    source('src/styles/messages.css'),
    source('src/styles/discussion-thread.css'),
  ])
  assert.ok(messageCss.includes('@keyframes qPrivateMessageEnter'))
  assert.ok(messageCss.includes('@media(max-width:520px)'))
  assert.ok(messageCss.includes('@media(prefers-reduced-motion:reduce)'))
  assert.ok(discussionCss.includes('@keyframes qthWorkspaceMessageEnter'))
  assert.ok(discussionCss.includes('@media(prefers-reduced-motion:reduce)'))
})

test('workspace messages render one profile per message, keeping the sender avatar on the correct side', async () => {
  const thread = await source('src/components/DiscussionThread.tsx')
  assert.ok(thread.includes('{!mine && !grouped && <button type="button" className="qth-chat-message__avatar"'))
  assert.ok(thread.includes('{mine && !grouped && <button type="button" className="qth-chat-message__avatar is-own"'))
  assert.ok(!thread.includes('{!grouped && <button type="button" className="qth-chat-message__avatar"'))
})

test('Growth trends use a smooth, shape-preserving line instead of angular polylines', async () => {
  const [growth, css] = await Promise.all([
    source('src/screens/Growth.tsx'),
    source('src/styles/growth.css'),
  ])
  assert.ok(growth.includes('function smoothTrendPath'))
  assert.ok(growth.includes('const activeLine = smoothTrendPath(activePoints)'))
  assert.ok(growth.includes('const signupLine = smoothTrendPath(signupPoints)'))
  assert.ok(growth.includes('<path d={activeLine} pathLength={1} className="growth-trend-line is-active-users" />'))
  assert.ok(growth.includes('<path d={signupLine} pathLength={1} className="growth-trend-line is-signups" />'))
  assert.ok(!growth.includes('<polyline points={activeLine}'))
  assert.ok(css.includes('@keyframes growth-trend-reveal'))
  assert.ok(css.includes('.growth-trend-line.is-signups{stroke:#39D98A'))
})
