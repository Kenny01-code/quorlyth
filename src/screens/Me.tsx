import { useParams } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../lib/Icon'
import { Gate } from '../components/Gate'
import { CropModal } from '../components/CropModal'
import { ShareCard } from '../components/ShareCard'
import { Heat, Funnel, TopList } from '../components/Charts'
import { useChartSettings, TITLES } from '../lib/chartSettings'
import { IdeaCard } from '../components/IdeaCard'
import { Av, Empty, Head } from '../components/ui'
import { useApp } from '../data/AppProvider'
import { STATUS_LABEL } from '../lib/types'
import { useUserState } from '../lib/userState'
import { useDraftState } from '../lib/useDraftState'
import { communityOwnerLookup, isCommunityOwnerContribution } from '../lib/contributors'
import { CommunityCreatorBadge, PlatformAdminBadge } from '../components/RoleBadges'
import { when } from '../lib/util'

export function Me() {
  const { id } = useParams()
  return <Gate>{id ? <Public id={id} /> : <Mine />}</Gate>
}

function Mine() {
  const a = useApp()
  const nav = useNavigate()
  const me = a.me!
  const us = useUserState()
  const { cs } = useChartSettings()
  const saved = a.data.ideas.filter(i => us.st.saved?.[i.id])
  const savedPromotions = a.data.promotions.filter(p => us.st.saved?.['promotion:' + p.id])
  const q = a.data.profiles[me.id] || { id: me.id }
  const profileBase = { name: q.name || '', head: q.head || '', bio: q.bio || '' }
  const [f, setF, clearProfileDraft] = useDraftState(`q-draft:${me.id}:profile`, profileBase)
  const [crop, setCrop] = useState<File | null>(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const my = a.data.ideas.filter(i => i.authorId === me.id).sort((x, y) => y.at - x.at)
  const created = a.data.communities.filter(c => a.ownsCommunity(c.id))
  const joined = a.data.communities.filter(c => a.joined(c.id) && !a.ownsCommunity(c.id))
  const communities = [...created, ...joined]
  const rc = my.reduce((n, i) => n + a.votesOf(i.id), 0)
  const communityIds = new Set(created.map(c => c.id))
  const communityIdeas = a.data.ideas.filter(i => communityIds.has(i.cid))
  const ownersByCommunity = communityOwnerLookup(a.data.communities)
  const rankedCommunityIdeas = communityIdeas.filter(i => !isCommunityOwnerContribution(i, ownersByCommunity))
  const communityBackings = communityIdeas.reduce((n, i) => n + a.votesOf(i.id), 0)
  const shareReady = communityIdeas.filter(i => a.statusOf(i.id) === 'promoted').length
  const selectedIdeas = communityIdeas.filter(i => a.statusOf(i.id) === 'selected').length
  const contributorStats = Object.values(rankedCommunityIdeas.reduce<Record<string, { id: string; ideas: number; backings: number }>>((acc, idea) => {
    const current = acc[idea.authorId] || { id: idea.authorId, ideas: 0, backings: 0 }
    current.ideas += 1
    current.backings += a.votesOf(idea.id)
    acc[idea.authorId] = current
    return acc
  }, {}))
  const contributorSource = Object.fromEntries(contributorStats.map(person => [person.id, cs.top.m === 'backs' ? person.backings : person.ideas])) as Record<string, number>
  const contributorIds = Object.keys(contributorSource).sort((x, y) => contributorSource[y] - contributorSource[x]).slice(0, cs.top.n)
  const communityMemberIds = new Set<string>()
  Object.entries(a.data.members).forEach(([uid, memberships]) => { if (Object.entries(memberships || {}).some(([cid, joined]) => joined && communityIds.has(cid))) communityMemberIds.add(uid) })
  const url = location.origin + '/me/' + me.id
  const photo = photoPreview || q.photo || q.authAvatarUrl || me.avatarUrl || ''
  const avatarName = a.nm(me.id)
  const avatarInitials = avatarName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase() || 'M'

  const access: [string, string, string, boolean][] = [
    ['idea', 'Share ideas', 'Post to communities you join.', a.canPost()],
    ['support', 'Back and reply', 'Back ideas and join the discussion.', true],
    ['edit', 'Profile and photo', 'Edit your name, bio and cropped photo.', true],
    ['queue', 'AI review', 'Score and explain every idea.', a.owner],
    ['insight', 'Analytics', 'Charts built from your real activity.', a.owner],
    ['promote', 'Publish posts', 'Turn selected ideas into posts.', a.owner],
  ]

  return (
    <>
      <Head kicker="My space" title="Your profile." right={<><button className="btn" onClick={() => nav('/me/' + me.id)}><Icon name="review" size={16} />View public profile</button>{' '}<button className="btn" onClick={() => a.backend?.auth.signOut()}><Icon name="private" size={16} />Sign out</button></>} />

      <div className="grid g2" style={{ marginBottom: 18 }}>
        <div className="glass pad">
          <div className="pw">
            <div className="pwrap">
              <button className="pav" aria-label="Choose a new profile photo" title="Change profile photo" onClick={() => file.current?.click()}>
                <span className="pav-initials" aria-hidden="true">{avatarInitials}</span>{photo && <img alt="" src={photo} onError={e => { e.currentTarget.style.display = 'none' }} />}<span className="cam"><Icon name="edit" size={14} /></span>
              </button>
            </div>
            <div className="myspace-role-line">{(a.platformAdmin || a.owner) ? <PlatformAdminBadge /> : created.length ? <CommunityCreatorBadge /> : <span className="chip">Member</span>}</div>
          </div>
          <input ref={file} type="file" accept="image/*" className="hide" onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) fl.size > 12e6 ? a.toast('That image is too large') : setCrop(fl) }} />
          <p className="dim" style={{ margin: '12px 0 0' }}>Profile edits are saved as a draft on this device until you save them.</p>
          <label className="field"><span>Display name</span><input value={f.name} maxLength={40} onChange={e => setF({ ...f, name: e.target.value })} placeholder={me.name} /></label>
          <label className="field"><span>Headline</span><input value={f.head} maxLength={80} onChange={e => setF({ ...f, head: e.target.value })} placeholder="Songwriter, designer, superfan" /></label>
          <label className="field"><span>About you</span><textarea value={f.bio} maxLength={280} onChange={e => setF({ ...f, bio: e.target.value })} placeholder="A few words for the community" /></label>
          <div className="acts"><button className="btn p" onClick={async () => { if (await a.saveProfile(f)) clearProfileDraft(f) }}><Icon name="edit" size={16} />Save profile</button><button className="btn" onClick={() => clearProfileDraft(profileBase)}><Icon name="rotate" size={16} />Discard draft</button></div>
        </div>
        <div style={{ display: 'grid', gap: 18, alignContent: 'start' }}>
          <div className="glass pad"><div className="stat3"><div><p className="dim">Ideas</p><p className="num">{my.length}</p></div><div><p className="dim">Backings</p><p className="num">{rc}</p></div><div><p className="dim">Communities</p><p className="num">{communities.length}</p></div></div></div>
          <ShareCard title="Your profile link" url={url} sub="Anyone with the link can see your profile." />
          <div className="glass pad"><h3 style={{ marginBottom: 8 }}>Communities</h3>
            {communities.length ? communities.map(c => <div key={c.id} className="row" onClick={() => nav('/communities/' + c.id)}><Icon name="community" /><div className="t"><h3 style={{ fontSize: 15 }}>{c.name}</h3><p className="dim">{a.ownsCommunity(c.id) ? <>{a.platformAdmin || a.owner ? <PlatformAdminBadge compact /> : <CommunityCreatorBadge compact />} · Created by you</> : 'Joined'}</p></div></div>) : <><p className="mut">You have not created or joined any yet.</p><div className="acts"><button className="btn p" onClick={() => nav('/communities')}>Discover communities</button></div></>}</div>
        </div>
      </div>
      
      <h3 style={{ margin: '34px 0 16px' }}>What you have access to</h3>
      <div className="grid g3" style={{ marginBottom: 18 }}>
        {access.map(([ic, t, d, on]) => <div key={t} className="glass lift acc"><div className="top"><Icon name={ic} size={26} /><span className={on ? 'chip on' : 'chip'}>{on ? 'Available' : 'Owners only'}</span></div><h3>{t}</h3><p className="dim">{d}</p></div>)}
      </div>
      <div className="grid g2"><div className="glass pad"><h3 style={{ marginBottom: 8 }}>Saved ideas</h3>
        {saved.length ? saved.map(i => <div key={i.id} className="row" onClick={() => nav('/idea/' + i.id)}><Icon name="save" /><div className="t"><h3 style={{ fontSize: 15 }}>{i.title}</h3><p className="dim">{a.nm(i.authorId)}</p></div></div>) : <p className="mut" style={{ padding: '14px 0' }}>Save an idea to find it here.</p>}
        <div className="q-saved-posts">
          <h4>Saved posts</h4>
          {savedPromotions.length ? savedPromotions.map(post => <div key={post.id} className="row" onClick={() => nav('/idea/' + post.ideaId + '?promotion=' + encodeURIComponent(post.id))}><Icon name="save" /><div className="t"><h3 style={{ fontSize: 14 }}>{post.text.slice(0, 88)}{post.text.length > 88 ? '…' : ''}</h3><p className="dim">{a.nm(post.by)} · {when(post.at)}</p></div></div>) : <p className="mut" style={{ padding: '10px 0 2px' }}>Save a promoted post to keep it here.</p>}
        </div>
      </div>
      <div className="glass pad"><h3 style={{ marginBottom: 8 }}>My contributions</h3>
        {my.length ? my.map(i => <div key={i.id} className="row" onClick={() => nav('/idea/' + i.id)}><div className="score" style={{ width: 44, height: 44 }}><Icon name={a.statusOf(i.id) === 'promoted' ? 'publish' : a.statusOf(i.id) === 'selected' ? 'select' : 'status'} size={18} /></div><div className="t"><h3>{i.title}</h3><p className="dim">{STATUS_LABEL[a.statusOf(i.id)]}, {a.votesOf(i.id)} backing</p></div></div>) : <p className="mut" style={{ padding: '14px 0' }}>You have not shared an idea yet.</p>}</div></div>
{created.length > 0 && (
      <section className="myspace-live-insights" aria-label="Owner insights for communities you manage">
        <div className="grid g2" style={{ marginBottom: 18 }}>
          <div className="glass pad">
            <div className="head" style={{ marginBottom: 6 }}><div><h3>{TITLES.heat}</h3><p className="dim">By day and time, all time</p></div></div>
            <div className="chs"><Heat ideas={communityIdeas} val={cs.heat.val} /></div>
          </div>
          <div className="glass pad">
            <div className="head" style={{ marginBottom: 6 }}><div><h3>{TITLES.fun}</h3><p className="dim">How people move through your space</p></div></div>
            <div className="chs"><Funnel rows={[['Members', communityMemberIds.size], ['Contributors', contributorStats.length], ['Ideas', communityIdeas.length], ['Selected', selectedIdeas + shareReady], ['Ready to share', a.data.promotions.filter(p => communityIds.has(a.data.ideas.find(i => i.id === p.ideaId)?.cid || '')).length]]} o={cs.fun} /></div>
          </div>
        </div>
        <div className="glass pad">
          <div className="head" style={{ marginBottom: 6 }}><div><h3>{TITLES.top}</h3><p className="dim">Your most active people</p></div></div>
          <TopList ids={contributorIds} src={contributorSource} nm={a.nm} />
        </div>
      </section>
      )}
      {crop && <CropModal file={crop} onCancel={() => setCrop(null)} onSave={async d => { if (!await a.saveProfile({ photo: d })) return false; setPhotoPreview(d); setCrop(null); return true }} />}
    </>
  )
}

function Public({ id }: { id: string }) {
  const a = useApp()
  const [profileVisibility, setProfileVisibility] = useState<'public' | 'members' | 'private' | 'loading'>('loading')
  useEffect(() => {
    const store = a.backend?.store
    if (a.demo || !store) { setProfileVisibility('members'); return }
    return store.subscribe('data/users/' + id, docs => {
      const value = docs.find(doc => doc.id === 'state')?.data?.preferences?.profileVisibility
      setProfileVisibility(value === 'public' || value === 'private' ? value : 'members')
    }, error => console.warn('Could not load profile visibility preference:', error))
  }, [a.backend, a.demo, id])
  const { cs } = useChartSettings()
  const nav = useNavigate()
  const q = a.data.profiles[id]
  const my = a.data.ideas.filter(i => i.authorId === id).sort((x, y) => y.at - x.at)
  if (profileVisibility !== 'loading' && profileVisibility === 'private' && id !== a.me?.id) return <Empty icon="private" title="This profile is private" text="This member has chosen to keep their profile private." />
  if (profileVisibility === 'loading' && id !== a.me?.id) return <Empty icon="private" title="Checking profile visibility" text="Please wait while Quorlyth checks this member’s privacy preference." />
  const rc = my.reduce((n, i) => n + a.votesOf(i.id), 0)
  const isCreatorOf = (c: (typeof a.data.communities)[number]) => c.ownerId === id || c.createdBy === id || (id === a.me?.id && a.owner && !c.ownerId && !c.createdBy && a.ownsCommunity(c.id))
  // Public profiles only display listed communities; unlisted spaces remain private.
  const created = a.data.communities.filter(c => isCreatorOf(c) && c.vis !== 'unlisted')
  const jc = a.data.communities.filter(c => c.vis !== 'unlisted' && a.data.members[id]?.[c.id] && !isCreatorOf(c))
  const communities = [...created, ...jc]
  const activityCommunityIds = new Set(communities.map(c => c.id))
  const communityIdeas = a.data.ideas.filter(i => activityCommunityIds.has(i.cid))
  const ownersByCommunity = communityOwnerLookup(a.data.communities)
  const platformWideInsightsAccess = a.platformAdmin || a.platformOwner
  const insightCommunities = platformWideInsightsAccess ? communities : communities.filter(c => c.ownerId === a.me?.id || c.createdBy === a.me?.id)
  const insightCommunityIds = new Set(insightCommunities.map(c => c.id))
  const insightIdeas = a.data.ideas.filter(idea => insightCommunityIds.has(idea.cid))
  const rankedCommunityIdeas = insightIdeas.filter(i => !isCommunityOwnerContribution(i, ownersByCommunity))
  const shareReady = insightIdeas.filter(i => a.statusOf(i.id) === 'promoted').length
  const selectedIdeas = insightIdeas.filter(i => a.statusOf(i.id) === 'selected').length
  const communityBackings = communityIdeas.reduce((n, i) => n + a.votesOf(i.id), 0)
  const contributorStats = Object.values(rankedCommunityIdeas.reduce<Record<string, { id: string; ideas: number; backings: number }>>((acc, idea) => {
    const current = acc[idea.authorId] || { id: idea.authorId, ideas: 0, backings: 0 }
    current.ideas += 1
    current.backings += a.votesOf(idea.id)
    acc[idea.authorId] = current
    return acc
  }, {}))
  const contributorSource = Object.fromEntries(contributorStats.map(person => [person.id, cs.top.m === 'backs' ? person.backings : person.ideas])) as Record<string, number>
  const contributorIds = Object.keys(contributorSource).sort((x, y) => contributorSource[y] - contributorSource[x]).slice(0, cs.top.n)
  const communityMemberIds = new Set<string>()
  Object.entries(a.data.members).forEach(([uid, memberships]) => { if (Object.entries(memberships || {}).some(([cid, joined]) => joined && insightCommunityIds.has(cid))) communityMemberIds.add(uid) })
  const isPlatformAdmin = id === a.me?.id ? (a.platformAdmin || a.owner) : id === a.data.ownerId
  // Show the role badge even when the owner's communities are unlisted; never reveal those community names.
  const isCommunityCreator = a.data.communities.some(c => isCreatorOf(c))
  return (
    <>
      <div className="head"><div><button className="chip" onClick={() => nav(-1)}>Back</button></div><div className="public-profile-actions">{id === a.me?.id && <button className="btn" onClick={() => nav('/me')}><Icon name="edit" size={16} />Edit profile</button>}</div></div>
      <div className="glass pad">
        <div className="pw"><span className="avx" style={{ width: 112, height: 112 }}><Av id={id} size={112} /></span>
          <div style={{ minWidth: 0 }}><div className="profile-name-row"><h2 style={{ fontSize: 'clamp(28px,4vw,40px)' }}>{a.nm(id)}</h2>{isPlatformAdmin ? <PlatformAdminBadge /> : isCommunityCreator && <CommunityCreatorBadge />}</div>{created.length > 0 && !isPlatformAdmin && <p className="dim profile-creator-proof">{created.length} {created.length === 1 ? 'community' : 'communities'} started</p>}{q?.head && <p className="mut q-writeup" style={{ marginTop: 6 }}>{q.head}</p>}{q?.bio && <p className="q-writeup" style={{ marginTop: 14, maxWidth: 560, whiteSpace: 'pre-wrap' }}>{q.bio}</p>}</div></div>
        <div className="stat3" style={{ marginTop: 28 }}><div><p className="dim">Ideas</p><p className="num">{my.length}</p></div><div><p className="dim">Backings</p><p className="num">{rc}</p></div><div><p className="dim">Communities</p><p className="num">{communities.length}</p></div></div>
      </div>
      <ShareCard title="Profile link" url={location.origin + '/me/' + id} sub="Scan or open to view this profile." />
      <section className="public-profile-impact">
        <div className="profile-section-heading"><div><p className="dim">COMMUNITY IMPACT</p><h3>Ideas in motion</h3></div><span className="profile-section-mark"><Icon name="audience" size={19} /></span></div>
        <div className="profile-impact-grid">
          <div className="glass profile-impact-card"><span>Ideas in your communities</span><strong>{communityIdeas.length}</strong><small>Ideas shared inside communities you created</small></div>
          <div className="glass profile-impact-card"><span>Community backings</span><strong>{communityBackings}</strong><small>Support received by those ideas</small></div>
          <div className="glass profile-impact-card"><span>Communities created</span><strong>{created.length}</strong><small>Community spaces started by this member</small></div>
        </div>
      </section>

      {communities.length > 0 && <section className="public-created-communities">
        <div className="profile-section-heading"><div><p className="dim">OPEN THE DOOR</p><h3>Communities & share links</h3><p className="mut">Explore each community or scan its QR code to open the space.</p></div><span className="profile-section-mark"><Icon name="community" size={19} /></span></div>
        <div className="public-community-grid">{communities.map(c => {
          const items = a.data.ideas.filter(i => i.cid === c.id)
          const backs = items.reduce((n, i) => n + a.votesOf(i.id), 0)
          return <article className="glass public-community-card" key={c.id}>
            <button className="public-community-open" onClick={() => nav('/communities/' + c.id)}><span className="public-community-icon"><Icon name="community" size={21} /></span><span className="public-community-copy"><b>{c.name}</b><small>{created.some(own => own.id === c.id) ? 'Created by this member' : 'Member of this community'} · {items.length} {items.length === 1 ? 'idea' : 'ideas'} · {backs} backings</small>{created.some(own => own.id === c.id) ? (isPlatformAdmin ? <PlatformAdminBadge compact /> : <CommunityCreatorBadge compact />) : c.memberBadges?.[id] && <span className="community-member-badge"><span aria-hidden="true">✧</span>{c.memberBadges[id]}</span>}</span><Icon name="arrow-up-right" size={17} /></button>
            {c.purpose && <p className="mut public-community-purpose q-writeup">{c.purpose}</p>}
            <ShareCard title={c.name + ' link'} url={location.origin + '/communities/' + c.id} sub="Share this community with its direct link or QR code." />
          </article>
        })}</div>
      </section>}
      <h3 style={{ margin: '30px 0 14px' }}>Ideas</h3>
      {my.length ? <div className="grid g3">{my.map(i => <IdeaCard key={i.id} idea={i} />)}</div> : <Empty icon="idea" title="No ideas yet" text="Ideas this person shares will appear here." />}
      {insightCommunities.length > 0 && <section className="myspace-live-insights public-live-insights" aria-label="Live community insights">
        <div className="grid g2" style={{ marginBottom: 18 }}>
          <div className="glass pad">
            <div className="head" style={{ marginBottom: 6 }}><div><h3>{TITLES.heat}</h3><p className="dim">By day and time, all time</p></div></div>
            <div className="chs"><Heat ideas={insightIdeas} val={cs.heat.val} /></div>
          </div>
          <div className="glass pad">
            <div className="head" style={{ marginBottom: 6 }}><div><h3>{TITLES.fun}</h3><p className="dim">How people move through these visible community spaces</p></div></div>
            <div className="chs"><Funnel rows={[['Members', communityMemberIds.size], ['Contributors', contributorStats.length], ['Ideas', insightIdeas.length], ['Selected', selectedIdeas + shareReady], ['Ready to share', a.data.promotions.filter(p => insightIdeas.some(i => i.id === p.ideaId)).length]]} o={cs.fun} /></div>
          </div>
        </div>
        <div className="glass pad">
          <div className="head" style={{ marginBottom: 6 }}><div><h3>{TITLES.top}</h3><p className="dim">Your most active people in visible community spaces</p></div></div>
          <TopList ids={contributorIds} src={contributorSource} nm={a.nm} />
        </div>
      </section>}
    </>
  )
}
