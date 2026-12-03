import type { ReactNode } from 'react'
import { Fragment, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Av } from './ui'
import { Icon } from '../lib/Icon'
import { ChatAttachmentList } from './ChatMedia'
import { LinkPreviewList } from './LinkPreview'
import type { ChatAttachment } from './ChatMedia'
import { when } from '../lib/util'
import '../styles/discussion-thread.css'
import '../styles/idea-discussion-author.css'

export type DiscussionPoll = {
  question: string
  options: Array<{ id: string; label: string }>
  allowMultiple?: boolean
  closesAt?: number | null
}
export type DiscussionPollVote = {
  id: string
  projectId: string
  commentId: string
  userId: string
  optionIds: string[]
}
export type DiscussionEntry = {
  id: string
  authorId: string
  text: string
  at: number
  parentId?: string | null
  attachments?: ChatAttachment[]
  mentionedUserIds?: string[]
  mentionedEveryone?: boolean
  poll?: DiscussionPoll
  /** Ephemeral client-side state. Never persisted with a discussion record. */
  deliveryState?: 'sending' | 'sent'
}

export function DiscussionThread<T extends DiscussionEntry>({ comments, authorName, onReply, renderAuthor, emptyText = 'No discussion yet.', pollVotes = [], currentUserId, onPollVote, pollBusyId, layout = 'thread' }: {
  comments: T[]
  authorName: (userId: string) => string
  onReply?: (commentId: string) => void
  renderAuthor?: (comment: T) => ReactNode
  emptyText?: string
  pollVotes?: DiscussionPollVote[]
  currentUserId?: string
  onPollVote?: (commentId: string, optionIds: string[]) => void
  pollBusyId?: string
  /** Chat layout is opt-in for workspace conversations; Idea Discussion keeps the original thread layout. */
  layout?: 'thread' | 'chat'
}) {
  const nav = useNavigate()
  const roots = comments.filter(comment => !comment.parentId || !comments.some(parent => parent.id === comment.parentId))

  const conversationComments = layout === 'chat'
    ? [...comments].sort((first, second) => first.at - second.at || first.id.localeCompare(second.id))
    : []
  const formatConversationTime = (timestamp: number) => new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  const conversationDayLabel = (timestamp: number) => {
    const date = new Date(timestamp)
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    const difference = Math.round((today.getTime() - day.getTime()) / 86400000)
    if (difference === 0) return 'Today'
    if (difference === 1) return 'Yesterday'
    return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric', ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}) })
  }
  const renderConversationMessage = (comment: T, index: number): ReactNode => {
    const mine = !!currentUserId && comment.authorId === currentUserId
    const previous = conversationComments[index - 1]
    const isNewDay = !previous || new Date(previous.at).toDateString() !== new Date(comment.at).toDateString()
    const grouped = !!previous && previous.authorId === comment.authorId && !isNewDay && comment.at - previous.at < 5 * 60 * 1000
    const name = authorName(comment.authorId) || 'Quorlyth member'
    const parent = comment.parentId ? comments.find(item => item.id === comment.parentId) : undefined
    return (
      <Fragment key={comment.id}>
        {isNewDay && <div className="qth-chat-date-divider"><span>{conversationDayLabel(comment.at)}</span></div>}
        <article
          id={'qth-chat-message-' + comment.id}
          className={'qth-chat-message' + (mine ? ' is-mine' : ' is-other') + (grouped ? ' is-grouped' : '')}
          data-message-id={comment.id}
        >
          <div className="qth-chat-message__row">
            {!mine && !grouped && <button type="button" className="qth-chat-message__avatar" onClick={() => nav('/me/' + encodeURIComponent(comment.authorId))} aria-label={'View ' + name + "'s public profile"} title={'View ' + name + "'s public profile"}><Av id={comment.authorId} size={30} /></button>}
            <div className="qth-chat-message__stack">
              {!grouped && <div className="qth-chat-message__author">{mine ? 'You' : <button type="button" onClick={() => nav('/me/' + encodeURIComponent(comment.authorId))}>{name}</button>}</div>}
              <div className="qth-chat-message__bubble">
                {parent && <button
                  type="button"
                  className="qth-chat-message__reply-reference"
                  onClick={() => document.getElementById('qth-chat-message-' + parent.id)?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
                >
                  <strong>{parent.authorId === currentUserId ? 'You' : authorName(parent.authorId)}</strong>
                  <span>{parent.text.slice(0, 120)}</span>
                </button>}
                {comment.text && comment.text !== comment.poll?.question && <><p className="q-writeup qth-chat-message__text">{comment.text}</p><LinkPreviewList text={comment.text} compact /></>}
                {comment.poll && <DiscussionPollCard
                  commentId={comment.id}
                  poll={comment.poll}
                  votes={pollVotes.filter(vote => vote.commentId === comment.id)}
                  currentUserId={currentUserId}
                  onVote={onPollVote ? optionIds => onPollVote(comment.id, optionIds) : undefined}
                  busy={pollBusyId === comment.id}
                />}
                {comment.attachments?.length ? <ChatAttachmentList attachments={comment.attachments} /> : null}
                {!!comment.mentionedUserIds?.length && <p className="qth-chat-message__mentions">Tagged: {comment.mentionedEveryone ? '@everyone' : comment.mentionedUserIds.map(userId => authorName(userId)).join(', ')}</p>}
                <div className="qth-chat-message__footer">
                  <time dateTime={new Date(comment.at).toISOString()}>{formatConversationTime(comment.at)}</time>
                  {mine && <span className="qth-chat-message__delivery" aria-label={comment.deliveryState === 'sending' ? 'Sending message' : 'Message sent'}>{comment.deliveryState === 'sending' ? 'Sending…' : '✓ Sent'}</span>}
                </div>
              </div>
              {onReply && <button type="button" className="qth-chat-message__reply" onClick={() => onReply(comment.id)}><Icon name="message-square" size={12} />Reply</button>}
            </div>
            {mine && !grouped && <button type="button" className="qth-chat-message__avatar is-own" onClick={() => nav('/me/' + encodeURIComponent(comment.authorId))} aria-label="View your public profile"><Av id={comment.authorId} size={30} /></button>}
          </div>
        </article>
      </Fragment>
    )
  }

  const renderEntry = (comment: T, depth = 0): ReactNode => {
    const replies = comments.filter(item => item.parentId === comment.id)
    const name = authorName(comment.authorId) || 'Quorlyth member'
    return (
      <article key={comment.id} className="qth-discussion-entry" style={{ marginLeft: depth ? Math.min(depth, 4) * 14 : 0, paddingLeft: depth ? 12 : 0, borderLeft: depth ? '1px solid var(--line, rgba(255,255,255,.13))' : undefined }}>
        <div className="qth-discussion-entry__row">
          <Av id={comment.authorId} size={32} />
          <div className="qth-discussion-entry__content">
            <div className="qth-discussion-entry__meta">
              {renderAuthor ? renderAuthor(comment) : <button type="button" className="lk idea-discussion-author" onClick={() => nav('/me/' + comment.authorId)}>{name}</button>}
              <span className="dim">{when(comment.at)}</span>
              {comment.parentId ? <span className="qth-discussion-entry__reply-label">In reply</span> : null}
            </div>
            {comment.text && comment.text !== comment.poll?.question && <><p className="q-writeup qth-discussion-entry__text">{comment.text}</p><LinkPreviewList text={comment.text} compact /></>}
            {comment.poll && <DiscussionPollCard
              commentId={comment.id}
              poll={comment.poll}
              votes={pollVotes.filter(vote => vote.commentId === comment.id)}
              currentUserId={currentUserId}
              onVote={onPollVote ? optionIds => onPollVote(comment.id, optionIds) : undefined}
              busy={pollBusyId === comment.id}
            />}
            {comment.attachments?.length ? <ChatAttachmentList attachments={comment.attachments} /> : null}
            {!!comment.mentionedUserIds?.length && <p className="qth-discussion-entry__mentions">Tagged: {comment.mentionedEveryone ? '@everyone' : comment.mentionedUserIds.map(userId => authorName(userId)).join(', ')}</p>}
            {onReply && <button type="button" className="chip qth-discussion-reply" onClick={() => onReply(comment.id)}><Icon name="message-square" size={13} />Reply</button>}
          </div>
        </div>
        {replies.map(reply => renderEntry(reply, depth + 1))}
      </article>
    )
  }

  if (layout === 'chat') {
    return (
      <div className="qth-discussion-thread qth-discussion-thread--chat" role="log" aria-label="Team discussion messages" aria-live="polite" aria-relevant="additions text">
        {conversationComments.length
          ? conversationComments.map(renderConversationMessage)
          : <div className="qth-discussion-empty"><Icon name="message-square" size={20} /><span>{emptyText}</span></div>}
      </div>
    )
  }

  return (
    <div className="qth-discussion-thread" aria-label="Discussion messages">
      {roots.length ? roots.map(comment => renderEntry(comment)) : <div className="qth-discussion-empty"><Icon name="message-square" size={20} /><span>{emptyText}</span></div>}
    </div>
  )
}

function DiscussionPollCard({ commentId, poll, votes, currentUserId, onVote, busy }: {
  commentId: string
  poll: DiscussionPoll
  votes: DiscussionPollVote[]
  currentUserId?: string
  onVote?: (optionIds: string[]) => void
  busy: boolean
}) {
  const myVote = votes.find(vote => vote.userId === currentUserId)
  const myVoteKey = myVote?.optionIds.join('|') || ''
  const [selected, setSelected] = useState<string[]>(myVote?.optionIds || [])
  const closed = !!poll.closesAt && poll.closesAt <= Date.now()
  const total = votes.length

  useEffect(() => {
    setSelected(myVote?.optionIds || [])
  }, [commentId, myVoteKey])

  function toggleOption(optionId: string) {
    if (poll.allowMultiple) {
      setSelected(current => current.includes(optionId)
        ? current.filter(id => id !== optionId)
        : [...current, optionId])
    } else {
      setSelected([optionId])
    }
  }

  return <section className="qth-discussion-poll" aria-label={'Poll: ' + poll.question}>
    <div className="qth-discussion-poll__heading">
      <span><Icon name="chart-column" size={15} /> Team poll</span>
      <small>{total} vote{total === 1 ? '' : 's'}{closed ? ' · Closed' : poll.allowMultiple ? ' · Select multiple' : ' · One choice'}</small>
    </div>
    <h4>{poll.question}</h4>
    <div className="qth-discussion-poll__options">
      {poll.options.map(option => {
        const count = votes.filter(vote => vote.optionIds.includes(option.id)).length
        const percent = total ? Math.round(count / total * 100) : 0
        const isSelected = selected.includes(option.id)
        return <label className={'qth-discussion-poll__option' + (isSelected ? ' is-selected' : '')} key={option.id}>
          <input
            type={poll.allowMultiple ? 'checkbox' : 'radio'}
            name={'poll-' + commentId}
            checked={isSelected}
            disabled={closed || !onVote || busy}
            onChange={() => toggleOption(option.id)}
          />
          <span className="qth-discussion-poll__option-copy">
            <span>{option.label}</span>
            <small>{count} · {percent}%</small>
          </span>
          <span className="qth-discussion-poll__bar"><i style={{ width: percent + '%' }} /></span>
        </label>
      })}
    </div>
    <div className="qth-discussion-poll__footer">
      <small>{myVote ? 'Your vote is recorded. You can change it while the poll is open.' : closed ? 'Voting has ended.' : 'Your vote is visible to the project team.'}</small>
      {onVote && !closed && <button type="button" disabled={busy || selected.length === 0} onClick={() => onVote(selected)}>
        {busy ? 'Saving…' : myVote ? 'Update vote' : 'Vote'}
      </button>}
    </div>
  </section>
}
