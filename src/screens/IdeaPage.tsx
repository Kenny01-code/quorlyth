import { FormEvent, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Icon } from '../lib/Icon'
import { Gate } from '../components/Gate'
import { IdeaMediaGallery, Tags } from '../components/IdeaCard'
import { Av, Bar, Empty } from '../components/ui'
import { useApp, useComments } from '../data/AppProvider'
import { STATUS_LABEL } from '../lib/types'
import { userFacingMutationError } from '../lib/userFacingErrors'
import { when } from '../lib/util'
import { useUserState } from '../lib/userState'
import { reviewIdeas } from '../ai/review'
import { useDraftState } from '../lib/useDraftState'
import { PromotionPreview } from '../components/PromotionPreview'
import { ShareCard } from '../components/ShareCard'
import { DiscussionThread } from '../components/DiscussionThread'
import { LinkPreviewList } from '../components/LinkPreview'
import { ChatMediaComposer, ChatAttachment, ComposerDropZone, VoiceNoteDraft } from '../components/ChatMedia'

export function IdeaPage() {
  return <Gate allowPublic><Inner /></Gate>
}

function Inner() {
  const { id } = useParams()
  const a = useApp()
  const nav = useNavigate()
  const [searchParams] = useSearchParams()
  const comments = useComments(id || null)
  const [text, setText, clearReplyDraft] = useDraftState(`q-draft:${a.me?.id}:reply:${id || 'new'}`, '')
  const [replyFiles, setReplyFiles] = useState<File[]>([])
  const [replyFileCaptions, setReplyFileCaptions] = useState<string[]>([])
  const [replyVoiceNote, setReplyVoiceNote] = useState<VoiceNoteDraft | null>(null)
  const [editingIdea, setEditingIdea] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editBody, setEditBody] = useState('')
  const [editTags, setEditTags] = useState('')
  const [savingIdea, setSavingIdea] = useState(false)
  const us = useUserState()
  const [rev, setRev] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [voting, setVoting] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [applicationMessage, setApplicationMessage] = useState('')
  const [applying, setApplying] = useState(false)
  const [replying, setReplying] = useState(false)
  const [replyTo, setReplyTo] = useState<string | null>(null)
  const [mentionedUserIds, setMentionedUserIds] = useState<string[]>([])
  const [mentionOpen, setMentionOpen] = useState(false)
  const [mentionQuery, setMentionQuery] = useState('')
  const [mentionStart, setMentionStart] = useState(0)
  const [communityMemberIds, setCommunityMemberIds] = useState<string[]>([])
  const [mentionLoading, setMentionLoading] = useState(false)
  const idea = a.data.ideas.find(i => i.id === id)
  useEffect(() => {
    if (!mentionOpen || !idea || !a.backend) return
    let active = true
    setCommunityMemberIds([])
    setMentionLoading(true)
    a.backend.store.listCommunityMembers(idea.cid)
      .then(ids => { if (active) setCommunityMemberIds(ids) })
      .catch(error => { if (active) { setCommunityMemberIds([]); console.warn('Could not load community members for mentions:', error) } })
      .finally(() => { if (active) setMentionLoading(false) })
    return () => { active = false }
  }, [mentionOpen, idea?.cid, a.backend])
  if (!idea) return <Empty icon="idea" title="This idea is not available" text="It may have been removed."><button className="btn" style={{ marginTop: 12 }} onClick={() => nav('/communities')}>Back to communities</button></Empty>
  const ideaCommunity = a.data.communities.find(c => c.id === idea.cid)
  const archivedCommunity = !!ideaCommunity?.arch
  const r = a.data.reviews[idea.id]
  const s = a.statusOf(idea.id)
  const ideaPromotions = a.data.promotions.filter(item => item.ideaId === idea.id).sort((first, second) => second.at - first.at)
  const requestedPromotionId = searchParams.get('promotion')
  const promotion = (requestedPromotionId ? ideaPromotions.find(item => item.id === requestedPromotionId) : undefined) || ideaPromotions[0]
  const voted = a.iVoted(idea.id)
  const communityOwner = a.canManageCommunity(idea.cid)
  const myApplication = a.data.volunteers.filter(v => v.ideaId === idea.id && v.applicantId === a.me?.id).sort((x, y) => y.at - x.at)[0]
  const acceptedCollaborator = myApplication?.status === 'accepted'
  const canOpenWorkspace = communityOwner || acceptedCollaborator || idea.authorId === a.me?.id
  const canEditIdea = idea.authorId === a.me?.id || communityOwner
  const canDeleteIdea = idea.authorId === a.me?.id || a.ownsCommunity(idea.cid)
  const backers = Object.entries(a.data.votes)
    .filter(([, ideas]) => !!ideas?.[idea.id])
    .map(([uid]) => uid)
  const cname = ideaCommunity?.name || 'Community'
  const row = (l: string, v?: number) => v == null ? null : <div style={{ marginTop: 16 }}><div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="mut">{l}</span><span>{v}</span></div><Bar value={v} /></div>
  const startReply = (commentId?: string) => {
    setReplyTo(commentId || null)
    setMentionOpen(false)
    window.setTimeout(() => document.getElementById('idea-discussion-reply')?.focus(), 0)
  }
  const communityIdeaIds = new Set(a.data.ideas.filter(item => item.cid === idea.cid).map(item => item.id))
  const communityParticipantIds = [...new Set([
    ...communityMemberIds,
    ideaCommunity?.ownerId,
    ideaCommunity?.createdBy,
    idea.authorId,
    ...Object.entries(a.data.members)
      .filter(([, memberships]) => !!memberships?.[idea.cid])
      .map(([userId]) => userId),
    ...a.data.ideas.filter(item => item.cid === idea.cid).map(item => item.authorId),
    ...comments.map(comment => comment.authorId),
    ...a.data.volunteers
      .filter(application => communityIdeaIds.has(application.ideaId) && application.status === 'accepted')
      .map(application => application.applicantId),
    ...Object.entries(a.data.votes)
      .filter(([, votes]) => [...communityIdeaIds].some(communityIdeaId => !!votes?.[communityIdeaId]))
      .map(([userId]) => userId),
  ].filter((userId): userId is string => !!userId))]
  const matchingCommunityMembers = communityParticipantIds
    .filter(uid => uid !== a.me?.id)
    .map(uid => ({ id: uid, name: a.nm(uid) }))
    .filter(person => person.name && person.name.toLowerCase().includes(mentionQuery.trim().toLowerCase()))
    .sort((first, second) => first.name.localeCompare(second.name))
    .slice(0, 8)
  const updateReplyText = (value: string, cursorPosition: number) => {
    setText(value)
    setMentionedUserIds(current => current.filter(uid => value.includes('@' + a.nm(uid).replace(/^@/, ''))))
    const before = value.slice(0, cursorPosition)
    const match = before.match(/(^|\s)@([^\s@]*)$/)
    if (!match) {
      setMentionOpen(false)
      setMentionQuery('')
      return
    }
    setMentionStart(before.length - match[2].length - 1)
    setMentionQuery(match[2])
    setMentionOpen(true)
  }
  const chooseMention = (userId: string) => {
    const name = a.nm(userId).replace(/^@/, '').trim()
    const replacement = '@' + name + ' '
    setText(current => current.slice(0, mentionStart) + replacement + current.slice(mentionStart + mentionQuery.length + 1))
    setMentionedUserIds(current => [...new Set([...current, userId])])
    setMentionOpen(false)
    setMentionQuery('')
    window.setTimeout(() => document.getElementById('idea-discussion-reply')?.focus(), 0)
  }
  const toggleBacking = async () => {
    if (!ideaCommunity || archivedCommunity || voting) return
    setVoting(true)
    try {
      await a.vote(idea.id)
    } catch (error) {
      a.toast(userFacingMutationError(error, 'update your support for this idea'))
    } finally {
      setVoting(false)
    }
  }
  const deleteCurrentIdea = async () => {
    if (!canDeleteIdea || deleting) return
    const confirmed = window.confirm(
      'Permanently delete "' + idea.title + '" and its discussion, collaboration applications, project milestones, submissions, and linked private evidence? This cannot be undone.'
    )
    if (!confirmed) return
    setDeleting(true)
    try {
      const ok = await a.deleteIdea(idea.id)
      if (ok) nav('/communities/' + idea.cid)
    } catch (error) {
      a.toast(userFacingMutationError(error, 'delete this idea'))
    } finally {
      setDeleting(false)
    }
  }
  const beginIdeaEdit = () => {
    setEditTitle(idea.title)
    setEditBody(idea.body || '')
    setEditTags((idea.tags || []).join(', '))
    setEditingIdea(true)
  }
  const saveIdeaEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (savingIdea) return
    setSavingIdea(true)
    try {
      const ok = await a.updateIdea(idea.id, { title: editTitle, body: editBody, tags: editTags.split(',').map(tag => tag.trim()).filter(Boolean) })
      if (ok) setEditingIdea(false)
    } catch (error) {
      a.toast(userFacingMutationError(error, 'update this idea'))
    } finally {
      setSavingIdea(false)
    }
  }
  const postReply = async () => {
    if (replying) return
    const cleanText = text.trim()
    const fileCount = replyFiles.length + (replyVoiceNote ? 1 : 0)
    if (!cleanText && !fileCount) return a.toast('Write a reply or attach a file first')
    if (fileCount > 8) return a.toast('Attach up to 8 files per reply')
    setReplying(true)
    const uploaded: ChatAttachment[] = []
    try {
      const files = [...replyFiles, ...(replyVoiceNote ? [replyVoiceNote.file] : [])]
      for (const [fileIndex, file] of files.entries()) {
        if (!a.backend?.uploadChatFile) throw new Error('Secure discussion uploads are not configured for this session.')
        const path = await a.backend.uploadChatFile(idea.id, file)
        const isVoice = !!replyVoiceNote && file === replyVoiceNote.file
        uploaded.push({
          path, name: file.name.slice(0, 180), mimeType: file.type || 'application/octet-stream',
          size: file.size, uploadedAt: Date.now(), kind: isVoice ? 'voice' : 'file',
          ...(isVoice && replyVoiceNote ? { durationMs: replyVoiceNote.durationMs } : {}),
          ...(!isVoice && replyFileCaptions[fileIndex]?.trim() ? { caption: replyFileCaptions[fileIndex].trim().slice(0, 600) } : {}),
        })
      }
      const ok = await a.addComment(idea.id, cleanText, replyTo || undefined, mentionedUserIds, uploaded)
      if (ok) {
        clearReplyDraft('')
        setReplyFiles([])
        setReplyFileCaptions([])
        setReplyVoiceNote(null)
        setReplyTo(null)
        setMentionedUserIds([])
        setMentionOpen(false)
        setMentionQuery('')
      } else {
        await Promise.all(uploaded.map(file => a.backend?.deleteChatFile?.(file.path).catch(() => undefined)))
      }
    } catch (error) {
      await Promise.all(uploaded.map(file => a.backend?.deleteChatFile?.(file.path).catch(() => undefined)))
      a.toast(userFacingMutationError(error, 'post this reply'))
    } finally {
      setReplying(false)
    }
  }
  const renderDiscussionAuthor = (comment: { authorId: string }) => (
    <button type="button" className="lk idea-discussion-author" onClick={() => nav('/me/' + comment.authorId)}>{a.nm(comment.authorId)}</button>
  )
  return (
    <>
      <div className="head">
        <div className="acts" style={{ margin: 0, flexWrap: 'wrap' }}>
          <button className="chip" onClick={() => nav('/communities/' + idea.cid)}>Back to community</button>
          <button className="btn" type="button" onClick={() => setShareOpen(value => !value)}><Icon name="share" size={15} />{shareOpen ? 'Hide share link' : 'Share idea'}</button>
        </div>
      </div>
      {shareOpen && <ShareCard title={'Share ' + idea.title} url={window.location.origin + '/idea/' + idea.id} sub="Idea link. Community access rules still apply." />}
      {editingIdea && <div role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setEditingIdea(false) }} style={{ position: 'fixed', inset: 0, zIndex: 1000, display: 'grid', placeItems: 'center', padding: 18, background: 'rgba(12, 12, 12, .62)', backdropFilter: 'blur(8px)' }}>
        <form role="dialog" aria-modal="true" aria-labelledby="idea-edit-title" onSubmit={saveIdeaEdit} style={{ width: 'min(620px, 100%)', maxHeight: 'min(82vh, 760px)', overflowY: 'auto', padding: 22, border: '1px solid rgba(255,255,255,.13)', borderRadius: 20, background: '#171918', color: '#f5f0e8', boxShadow: '0 24px 90px rgba(0,0,0,.42)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 18 }}><div><p className="dim" style={{ margin: 0 }}>EDIT YOUR CONTRIBUTION</p><h2 id="idea-edit-title" style={{ margin: '5px 0 0' }}>Update idea</h2></div><button type="button" className="chip" onClick={() => setEditingIdea(false)} aria-label="Close edit form"><Icon name="x" size={16} /></button></div>
          <label className="field"><span>Title</span><input value={editTitle} onChange={event => setEditTitle(event.target.value)} maxLength={120} required /></label>
          <label className="field"><span>Description</span><textarea value={editBody} onChange={event => setEditBody(event.target.value)} rows={6} maxLength={2000} /></label>
          <label className="field"><span>Tags, separated by commas</span><input value={editTags} onChange={event => setEditTags(event.target.value)} maxLength={400} placeholder="design, community, launch" /></label>
          <div className="acts" style={{ justifyContent: 'flex-end', marginTop: 18 }}><button type="button" className="btn" onClick={() => setEditingIdea(false)} disabled={savingIdea}>Cancel</button><button type="submit" className="btn p" disabled={savingIdea || !editTitle.trim()}>{savingIdea ? 'Saving…' : 'Save changes'}</button></div>
        </form>
      </div>}
      {promotion && <PromotionPreview idea={idea} promotion={promotion} />}
      <div className="grid i2">
        <div className="glass pad">
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="chip">{STATUS_LABEL[s]}</span><span className="chip">{cname}</span>
            {canEditIdea && <button className="btn" type="button" style={{ marginLeft: 'auto' }} onClick={beginIdeaEdit}><Icon name="pencil" size={14} />Edit idea</button>}
            {canDeleteIdea && <button className="btn" type="button" style={{ marginLeft: 'auto' }} disabled={deleting} onClick={() => void deleteCurrentIdea()}><Icon name="trash" size={14} />{deleting ? 'Deleting idea…' : 'Delete idea'}</button>}
          </div>
          <div style={{ marginTop: 12 }}><Tags tags={idea.tags} /></div>
          <h2 style={{ margin: '18px 0 12px' }}>{idea.title}</h2>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
            <Av id={idea.authorId} size={32} /><button className="lk dim" onClick={() => nav('/me/' + idea.authorId)}>{a.nm(idea.authorId)}</button><span className="dim">{when(idea.at)}</span>
          </div>
          <p className="mut q-writeup" style={{ fontSize: 17, whiteSpace: 'pre-wrap' }}>{idea.body}</p>
          <IdeaMediaGallery idea={idea} />
          {idea.authorId === a.me?.id && <div className="reason" style={{ marginTop: 20 }}>
            <h3 style={{ fontSize: 18 }}>Your idea, your collaboration</h3>
            {a.data.projects[idea.id]
              ? <><p className="mut" style={{ marginTop: 6 }}>You can join the shared workspace as the idea creator and work alongside accepted contributors.</p><button className="btn p" style={{ marginTop: 12 }} onClick={() => nav('/collaboration/' + idea.id)}><Icon name="collab" size={15} />Open collaboration space</button></>
              : <p className="mut" style={{ marginTop: 6 }}>When the community manager creates a project or accepts a collaborator, you will be able to participate in the shared workspace for this idea.</p>}
          </div>}
          {!communityOwner && idea.authorId !== a.me?.id && <div className="reason" style={{ marginTop: 20 }}>
            <h3 style={{ fontSize: 18 }}>Collaborate on this idea</h3>
            <p className="mut" style={{ marginTop: 6 }}>Apply to join the work. If the owner accepts, your collaboration space will appear in Collaborations.</p>
            {archivedCommunity ? <span className="chip" style={{ marginTop: 12, display: 'inline-flex' }}>Archived community · applications closed</span>
              : acceptedCollaborator ? <button className="btn p" style={{ marginTop: 12 }} onClick={() => nav('/collaboration/' + idea.id)}><Icon name="collab" size={15} />Open collaboration space</button>
              : myApplication?.status === 'pending' ? <span className="chip" style={{ marginTop: 12, display: 'inline-flex' }}>Application pending review</span>
              : !a.joined(idea.cid) ? <div className="acts" style={{ marginTop: 12 }}><button className="btn" onClick={() => nav('/communities/' + idea.cid)}>Join this community to apply</button></div>
              : <form onSubmit={async event => {
                event.preventDefault()
                if (applying) return
                setApplying(true)
                try {
                  const ok = await a.applyToCollaborate(idea.id, applicationMessage)
                  if (ok) setApplicationMessage('')
                } catch (error) {
                  a.toast(userFacingMutationError(error, 'send your collaboration application'))
                } finally {
                  setApplying(false)
                }
              }} style={{ marginTop: 12 }}>
                <label className="field"><span>Why would you like to collaborate? (optional)</span><textarea value={applicationMessage} onChange={e => setApplicationMessage(e.target.value)} maxLength={600} placeholder="Share your skills, ideas, or how you can contribute…" /></label>
                <button className="btn p" disabled={applying}><Icon name="send" size={15} />{applying ? 'Sending application…' : 'Apply to collaborate'}</button>
              </form>}
          </div>}
          {r?.score != null && <div className="reason" style={{ marginTop: 26 }}><span className="dim">AI review {r.score}</span><p className="q-writeup">{r.reason}</p></div>}
          <h3 style={{ margin: '26px 0 4px' }}>Discussion</h3>
          <div className="idea-discussion-comment"><DiscussionThread comments={comments} authorName={a.nm} renderAuthor={renderDiscussionAuthor} onReply={startReply} emptyText="No replies yet. Start the conversation." /></div>
          {replyTo && <div className="chip" style={{ marginTop: 14, display: 'inline-flex', gap: 8 }}>Replying to {a.nm(comments.find(comment => comment.id === replyTo)?.authorId || '')} <button type="button" className="lk" onClick={() => setReplyTo(null)}>Cancel</button></div>}
          <div className="discussion-reply-compose">
            <label className="field discussion-reply-field"><span>Reply</span>
              <ComposerDropZone className="discussion-reply-input-row" files={replyFiles} onFilesChange={setReplyFiles} captions={replyFileCaptions} onCaptionsChange={setReplyFileCaptions} voiceNote={replyVoiceNote} disabled={replying} onError={message => a.toast(message)}>
                <ChatMediaComposer files={replyFiles} onFilesChange={setReplyFiles} voiceNote={replyVoiceNote} onVoiceNoteChange={setReplyVoiceNote} captions={replyFileCaptions} onCaptionsChange={setReplyFileCaptions} disabled={replying} inline />
                <textarea id="idea-discussion-reply" value={text} maxLength={1000} onChange={e => updateReplyText(e.target.value, e.currentTarget.selectionStart ?? e.target.value.length)} rows={3} placeholder="Write a reply… Type @ to mention someone in this community." />
              </ComposerDropZone>
            </label>
            <LinkPreviewList text={text} compact />
            {mentionOpen && <div className="discussion-mention-menu" role="listbox" aria-label="Community member mentions">
              {mentionLoading ? <p className="dim discussion-mention-status">Loading community members…</p>
                : matchingCommunityMembers.length ? matchingCommunityMembers.map(person => <button key={person.id} type="button" role="option" aria-selected="false" className="discussion-mention-option" onMouseDown={event => event.preventDefault()} onClick={() => chooseMention(person.id)}><Av id={person.id} size={28} /><span><strong>{person.name}</strong><small>Member of {cname}</small></span><Icon name="at-sign" size={14} /></button>)
                : <p className="dim discussion-mention-status">No matching members in this community.</p>}
            </div>}
          </div>
          <p className="dim">Type @ while writing to mention members of this idea’s community. Unfinished replies are saved as drafts on this device.</p>
          <div className="acts" style={{ marginTop: 14 }}><button type="button" className="btn p" disabled={replying || (!text.trim() && !replyFiles.length && !replyVoiceNote)} onClick={() => void postReply()}><Icon name="send" size={15} />{replying ? 'Posting reply…' : replyTo ? 'Post reply' : 'Reply'}</button><button type="button" className="chip" disabled={replying} onClick={() => { clearReplyDraft(''); setReplyFiles([]); setReplyFileCaptions([]); setReplyVoiceNote(null); setReplyTo(null); setMentionedUserIds([]); setMentionOpen(false); setMentionQuery('') }}>Discard draft</button></div>
        </div>
        <div className="glass pad">
          <button disabled={!ideaCommunity || archivedCommunity || voting} className={voted ? 'btn' : 'btn p'} style={{ width: '100%', justifyContent: 'center' }} onClick={() => { void toggleBacking() }}><Icon name="support" />{!ideaCommunity ? 'Loading community…' : archivedCommunity ? 'Archived · read-only' : voting ? 'Saving…' : voted ? 'Backed' : 'Back this idea'}</button>
          <p className="num" style={{ textAlign: 'center' }}>{a.votesOf(idea.id)}</p><p className="dim" style={{ textAlign: 'center' }}>members backing</p>
          <div style={{ marginTop: 18 }}>
            <h3 style={{ marginBottom: 10 }}>People backing this idea</h3>
            {backers.length ? <div className="idea-backer-list">{backers.map(uid => <div className="idea-backer-row" key={uid}><Av id={uid} size={30} /><div className="idea-backer-row__copy"><button type="button" className="idea-backer-name" onClick={() => nav('/me/' + encodeURIComponent(uid))}>{a.nm(uid)}</button><p className="idea-backer-caption">Supporting this idea</p></div></div>)}</div> : <p className="mut" style={{ fontSize: 14 }}>No one has backed this idea yet.</p>}
          </div>
          <button className="btn" style={{ width: '100%', justifyContent: 'center', marginTop: 14 }} onClick={() => us.patch({ saved: { [idea.id]: !us.st.saved?.[idea.id] } })}><Icon name="save" />{us.st.saved?.[idea.id] ? 'Saved' : 'Save for later'}</button>
          {r?.score != null && <>{row('Originality', r.o)}{row('Feasibility', r.f)}{row('Relevance', r.r)}</>}
          {(a.data.projects[idea.id] || s === 'selected' || s === 'promoted') && <div className="acts" style={{ marginTop: 14 }}>
            <button className="btn" onClick={() => nav('/projects?idea=' + encodeURIComponent(idea.id))}><Icon name="insight" size={16} />{a.data.projects[idea.id] ? 'View project progress' : 'View selected idea progress'}</button>
            {canOpenWorkspace && a.data.projects[idea.id] && <button className="btn p" onClick={() => nav('/collaboration/' + idea.id)}><Icon name="collab" size={16} />Open collaboration space</button>}
          </div>}
          {a.owner && (
            <div className="acts">
              <button className="btn" disabled={rev} onClick={async () => { setRev(true); try { await reviewIdeas(a, [idea]); a.toast('Reviewed') } catch (e: any) { console.error('Quorlyth AI idea review failed:', e); a.toast(userFacingMutationError(e, 'review this idea')) } setRev(false) }}><span className="aiic"><Icon name="spark" size={16} /></span>{rev ? 'Reviewing...' : 'Review with AI'}</button>
              <button className="btn p" onClick={() => a.setStatus(idea.id, 'selected')}><Icon name="approve" />Select</button>
              <button className="btn" onClick={() => a.setStatus(idea.id, 'held')}><Icon name="hold" />Hold</button>
              <button className="btn" onClick={() => a.setStatus(idea.id, 'declined')}><Icon name="decline" />Decline</button>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
