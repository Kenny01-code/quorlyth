import { FormEvent, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../lib/Icon'
import { Av } from './ui'
import { useApp, usePromotionComments } from '../data/AppProvider'
import { useUserState } from '../lib/userState'
import { Idea, Promotion } from '../lib/types'
import { when } from '../lib/util'
import { ChatAttachmentList } from './ChatMedia'
import '../styles/promoted-social-post.css'

const PLATFORM_LABEL: Record<string, string> = {
  instagram: 'Instagram', x: 'X', tiktok: 'TikTok', linkedin: 'LinkedIn',
  facebook: 'Facebook', threads: 'Threads', bluesky: 'Bluesky', reddit: 'Reddit',
  whatsapp: 'WhatsApp', telegram: 'Telegram', youtube: 'YouTube',
}

export function PromotionPreview({ idea, promotion, compact = false }: {
  idea: Idea; promotion: Promotion; compact?: boolean
}) {
  const app = useApp()
  const nav = useNavigate()
  const { st: userState, patch } = useUserState()
  const comments = usePromotionComments(promotion.id)
  const [commentText, setCommentText] = useState('')
  const [replyText, setReplyText] = useState('')
  const [replyingTo, setReplyingTo] = useState<string | null>(null)
  const [commentsOpen, setCommentsOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [likeBusy, setLikeBusy] = useState(false)
  const [heartBurst, setHeartBurst] = useState(false)
  const [commentOrder, setCommentOrder] = useState<'newest' | 'oldest'>('newest')
  const community = app.data.communities.find(item => item.id === idea.cid)
  const postLikes = useMemo(
    () => app.data.promotionLikes.filter(item => item.promotionId === promotion.id && item.liked),
    [app.data.promotionLikes, promotion.id],
  )
  const liked = !!app.me && postLikes.some(item => item.userId === app.me?.id)
  const savedKey = 'promotion:' + promotion.id
  const saved = !!userState.saved?.[savedKey]
  const shareUrl = typeof window !== 'undefined'
    ? window.location.origin + '/post/' + encodeURIComponent(promotion.id)
    : '/post/' + encodeURIComponent(promotion.id)
  const platform = promotion.platform ? PLATFORM_LABEL[promotion.platform] || promotion.platform : 'Quorlyth'
  const isPublished = promotion.status === 'published' && promotion.published === true
  const rootComments = useMemo(() => {
    const known = new Set(comments.map(comment => comment.id))
    return comments
      .filter(comment => !comment.parentId || !known.has(comment.parentId))
      .sort((first, second) => commentOrder === 'newest' ? second.at - first.at : first.at - second.at)
  }, [comments, commentOrder])
  const repliesByComment = useMemo(() => {
    const grouped = new Map<string, typeof comments>()
    comments.forEach(comment => {
      if (!comment.parentId) return
      grouped.set(comment.parentId, [...(grouped.get(comment.parentId) || []), comment])
    })
    grouped.forEach(items => items.sort((first, second) => first.at - second.at))
    return grouped
  }, [comments])
  const visibleComments = commentsOpen ? rootComments.slice(0, 8) : rootComments.slice(0, 2)

  const requestSignIn = (reason: string) => {
    app.toast('Sign in to ' + reason + '.')
    nav('/signin?next=' + encodeURIComponent(window.location.pathname + window.location.search))
  }
  const copy = async (value: string, message: string) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(value)
      app.toast(message)
    } catch { app.toast('Your browser could not copy automatically. Select the post text and copy it instead.') }
  }
  const share = async () => {
    setMenuOpen(false)
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: idea.title, text: promotion.text, url: shareUrl }); return }
      catch (error) { if ((error as { name?: string })?.name === 'AbortError') return }
    }
    await copy(shareUrl, 'Post link copied. It opens this exact promoted post.')
  }
  const toggleLike = async () => {
    if (!app.me) return requestSignIn('like this post')
    if (likeBusy) return
    setLikeBusy(true)
    setHeartBurst(true)
    window.setTimeout(() => setHeartBurst(false), 760)
    try {
      const updated = await app.togglePromotionLike(promotion.id)
      if (!updated) setHeartBurst(false)
    } finally { setLikeBusy(false) }
  }
  const toggleSave = async () => {
    if (!app.me) return requestSignIn('save this post')
    const next = !saved
    try {
      await patch({ saved: { [savedKey]: next } })
      app.toast(next ? 'Post saved to My space' : 'Post removed from saved items')
    } catch { app.toast('Could not update your saved posts. Please try again.') }
  }
  const submitComment = async (event: FormEvent<HTMLFormElement>, parentId?: string) => {
    event.preventDefault()
    const text = (parentId ? replyText : commentText).trim()
    if (!text) return
    if (!app.me) return requestSignIn('comment on this post')
    const posted = await app.addPromotionComment(promotion.id, text, parentId)
    if (!posted) return
    if (parentId) {
      setReplyText('')
      setReplyingTo(null)
    } else {
      setCommentText('')
    }
    setCommentsOpen(true)
  }
  const renderComment = (comment: typeof comments[number], nested = false) => {
    const replies = repliesByComment.get(comment.id) || []
    return (
      <div className={nested ? 'q-social-post__comment q-social-post__comment--reply' : 'q-social-post__comment'} key={comment.id}>
        <Av id={comment.authorId} size={nested ? 27 : 32} />
        <div className="q-social-post__comment-main">
          <div className="q-social-post__comment-bubble">
            <div className="q-social-post__comment-meta"><strong>{app.nm(comment.authorId)}</strong><time>{when(comment.at)}</time></div>
            <p>{comment.text}</p>
          </div>
          {!nested && <div className="q-social-post__comment-tools">
            <button type="button" onClick={() => app.toast('Comment reactions are coming to this conversation.')}>React</button>
            {!compact && <button type="button" onClick={() => { setReplyingTo(comment.id); setCommentsOpen(true) }}>Reply{replies.length ? ' · ' + replies.length : ''}</button>}
            <button type="button" onClick={() => void copy(shareUrl + '#comment-' + comment.id, 'Comment link copied')}>Share</button>
          </div>}
          {replies.length > 0 && <div className="q-social-post__thread">{replies.map(reply => renderComment(reply, true))}</div>}
          {!nested && !compact && replyingTo === comment.id && (
            <form className="q-social-post__reply-form" onSubmit={event => void submitComment(event, comment.id)}>
              <Av id={app.me?.id || comment.authorId} size={27} />
              <input value={replyText} maxLength={2000} onChange={event => setReplyText(event.target.value)} placeholder={'Reply to ' + app.nm(comment.authorId) + '…'} aria-label="Write a reply" autoFocus />
              <button type="submit" disabled={!replyText.trim()} aria-label="Post reply"><Icon name="arrow-up-right" size={15} /></button>
              <button type="button" className="q-social-post__reply-cancel" onClick={() => { setReplyingTo(null); setReplyText('') }}>Cancel</button>
            </form>
          )}
        </div>
      </div>
    )
  }

  return (
    <article className={['q-social-post', compact ? 'q-social-post--compact' : ''].filter(Boolean).join(' ')} aria-label="Promoted community post">
      <div className="q-social-post__ambient" aria-hidden="true" />
      <header className="q-social-post__header">
        <Av id={promotion.by} size={compact ? 42 : 48} />
        <div className="q-social-post__identity">
          <div className="q-social-post__name-line">
            <strong>{app.nm(promotion.by)}</strong>
            <span className="q-social-post__verified" aria-label="Quorlyth community post"><Icon name="check" size={11} /></span>
          </div>
          <div className="q-social-post__meta"><span>{community?.name || 'Quorlyth community'}</span><span aria-hidden="true">·</span><time dateTime={new Date(promotion.at).toISOString()}>{when(promotion.at)}</time><span aria-hidden="true">·</span><span className="q-social-post__public"><Icon name="globe" size={11} /> Public</span></div>
        </div>
        <span className="q-social-post__status"><span className="q-social-post__status-dot" />{isPublished ? 'PROMOTED' : 'READY TO SHARE'}</span>
        <div className="q-social-post__menu-wrap">
          <button type="button" className="q-social-post__more" aria-label="More post options" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><Icon name="more" size={19} /></button>
          {menuOpen && <div className="q-social-post__menu" role="menu">
            <button type="button" role="menuitem" onClick={() => void copy(promotion.text, 'Post text copied')}><Icon name="copy" size={14} />Copy post text</button>
            <button type="button" role="menuitem" onClick={() => void copy(shareUrl, 'Post link copied')}><Icon name="link" size={14} />Copy post link</button>
            <button type="button" role="menuitem" onClick={() => void share()}><Icon name="share" size={14} />Share outside Quorlyth</button>
            <button type="button" role="menuitem" onClick={() => nav('/idea/' + idea.id + '?promotion=' + encodeURIComponent(promotion.id))}><Icon name="arrow-up-right" size={14} />Open original idea</button>
          </div>}
        </div>
      </header>

      <div className="q-social-post__caption">
        <p className="q-social-post__copy">{promotion.text}</p>
        {promotion.platform && <span className="q-social-post__channel"><Icon name="send" size={12} /> Prepared for {platform}</span>}
      </div>

      {!!promotion.attachments?.length && <div
        className="q-social-post__media"
        aria-label="Post media"
        onDoubleClick={() => { if (!liked) void toggleLike(); else { setHeartBurst(true); window.setTimeout(() => setHeartBurst(false), 760) } }}
      >
        <ChatAttachmentList attachments={promotion.attachments} />
        {heartBurst && <span className="q-social-post__media-heart" aria-hidden="true"><Icon name="heart" size={76} /></span>}
        <span className="q-social-post__media-hint">DOUBLE TAP TO LIKE</span>
      </div>}

      {!compact && !!promotion.credits?.length && <div className="q-social-post__credits">
        <span className="q-social-post__credits-label">CREDITED CONTRIBUTORS</span>
        <div className="q-social-post__credit-list">
          {promotion.credits.slice(0, 8).map(userId => <span className="q-social-post__credit" key={userId}><Av id={userId} size={22} /><span>{app.nm(userId)}</span></span>)}
          {promotion.credits.length > 8 && <span className="q-social-post__credit-extra">+{promotion.credits.length - 8}</span>}
        </div>
      </div>}

      <div className="q-social-post__engagement" aria-live="polite">
        <div className="q-social-post__engagement-likes">
          {postLikes.length > 0 && <span className="q-social-post__avatar-stack">{postLikes.slice(0, 3).map(item => <Av key={item.userId} id={item.userId} size={21} />)}</span>}
          <span><strong>{postLikes.length.toLocaleString()}</strong> {postLikes.length === 1 ? 'connection' : 'connections'}</span>
        </div>
        <button type="button" className="q-social-post__comment-count" onClick={() => setCommentsOpen(value => !value)}>{comments.length.toLocaleString()} {comments.length === 1 ? 'comment' : 'comments'}</button>
      </div>

      <div className="q-social-post__actions">
        <button type="button" className={['q-social-post__action', liked ? 'is-active' : ''].join(' ')} onClick={() => void toggleLike()} disabled={likeBusy} aria-pressed={liked}>
          <span className="q-social-post__action-icon q-social-post__heart" aria-hidden="true"><Icon name="heart" size={18} /></span><span>{liked ? 'Liked' : 'Like'}</span>
        </button>
        <button type="button" className="q-social-post__action" onClick={() => setCommentsOpen(value => !value)} aria-expanded={commentsOpen}><Icon name="message" size={17} /><span>Comment</span></button>
        <button type="button" className="q-social-post__action" onClick={() => void share()}><Icon name="repeat" size={17} /><span>Share</span></button>
        <button type="button" className="q-social-post__action" onClick={() => void share()}><Icon name="send" size={17} /><span>Send</span></button>
        <button type="button" className={['q-social-post__action', saved ? 'is-saved' : ''].join(' ')} onClick={() => void toggleSave()} aria-pressed={saved}><Icon name="save" size={17} /><span>{saved ? 'Saved' : 'Save'}</span></button>
      </div>

      <section className="q-social-post__discussion" aria-label="Post discussion">
        <div className="q-social-post__discussion-head">
          <div><span>THE CONVERSATION</span><small>{comments.length ? comments.length + ' replies and comments' : 'A space for thoughtful replies'}</small></div>
          <button type="button" onClick={() => setCommentsOpen(value => !value)}>{commentsOpen ? 'Collapse' : 'View conversation'} <Icon name="arrow-up-right" size={13} /></button>
        </div>
        {visibleComments.length > 0 ? <>
          <div className="q-social-post__conversation-tools">
            <span>{rootComments.length} conversation threads</span>
            <button type="button" onClick={() => setCommentOrder(value => value === 'newest' ? 'oldest' : 'newest')}>{commentOrder === 'newest' ? 'Newest first' : 'Oldest first'} <Icon name="chevron-down" size={12} /></button>
          </div>
          <div className="q-social-post__comments">{visibleComments.map(comment => renderComment(comment))}</div>
          {commentsOpen && rootComments.length > visibleComments.length && <button type="button" className="q-social-post__load-comments" onClick={() => setCommentOrder(value => value === 'newest' ? 'oldest' : 'newest')}>CHANGE CONVERSATION ORDER <Icon name="arrow-up-right" size={12} /></button>}
        </> : <p className="q-social-post__empty-comments">No comments yet. Start the conversation.</p>}
        {!compact && (app.me
          ? <form className="q-social-post__comment-form" onSubmit={event => void submitComment(event)}>
              <Av id={app.me.id} size={32} />
              <input value={commentText} maxLength={2000} onChange={event => setCommentText(event.target.value)} placeholder="Add something meaningful to the conversation…" aria-label="Write a comment" />
              <button type="submit" disabled={!commentText.trim()} aria-label="Post comment"><Icon name="arrow-up-right" size={16} /></button>
            </form>
          : <button type="button" className="q-social-post__signin-comment" onClick={() => requestSignIn('join the conversation')}>Sign in to join the conversation</button>)}
      </section>

      <footer className="q-social-post__source">
        <span className="q-social-post__source-icon"><Icon name="idea" size={17} /></span>
        <div className="q-social-post__source-copy"><small>THE IDEA BEHIND THIS POST</small><strong>{idea.title}</strong><span>{community?.name || 'Community'} · Original Quorlyth idea</span></div>
        <button type="button" onClick={() => nav('/idea/' + idea.id + '?promotion=' + encodeURIComponent(promotion.id))} aria-label="Open the original idea"><Icon name="arrow-up-right" size={16} /></button>
      </footer>
    </article>
  )
}
