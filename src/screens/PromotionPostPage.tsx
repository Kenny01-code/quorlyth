import { useNavigate, useParams } from 'react-router-dom'
import { Av } from '../components/ui'
import { Gate } from '../components/Gate'
import { PromotionPreview } from '../components/PromotionPreview'
import { useApp } from '../data/AppProvider'
import '../styles/promotion-post-page.css'

export function PromotionPostPage() {
  return <Gate allowPublic><Inner /></Gate>
}

function Inner() {
  const { id } = useParams()
  const nav = useNavigate()
  const app = useApp()

  if (!app.ready || !app.dataReady) {
    return <div className="q-post-page"><div className="q-post-page__loading"><span>QUORLYTH</span><i /><i /><i /></div></div>
  }

  const promotion = app.data.promotions.find(item =>
    item.id === id && item.status === 'published' && item.published === true
  )
  const idea = promotion ? app.data.ideas.find(item => item.id === promotion.ideaId) : null

  if (!promotion || !idea) {
    return <div className="q-post-page">
      <header className="q-post-page__topbar">
        <button type="button" className="q-post-page__brand" onClick={() => nav('/')}>
          <span className="q-post-page__brand-mark">Q</span>
          <span>Quorlyth</span>
        </button>
        <span className="q-post-page__top-label">COMMUNITY POSTS</span>
      </header>
      <main className="q-post-page__missing">
        <span>404 / PRIVATE POST</span>
        <h1>This post isn’t available.</h1>
        <p>It may have been removed, or the original community is private.</p>
        <button type="button" onClick={() => nav('/')}>Explore Quorlyth</button>
      </main>
    </div>
  }

  const community = app.data.communities.find(item => item.id === idea.cid)

  return <div className="q-post-page">
    <header className="q-post-page__topbar">
      <button type="button" className="q-post-page__brand" onClick={() => nav('/')}>
        <span className="q-post-page__brand-mark">Q</span>
        <span>Quorlyth</span>
        <small>COMMUNITY FEED</small>
      </button>
      <div className="q-post-page__top-actions">
        <span>{community?.name || 'Community post'}</span>
        <button type="button" onClick={() => nav('/idea/' + idea.id)}>View original idea</button>
      </div>
    </header>

    <main className="q-post-page__content">
      <div className="q-post-page__intro">
        <span className="q-post-page__eyebrow">A COMMUNITY POST / QUORLYTH</span>
        <h1>One post. A whole community.</h1>
        <p>Join the conversation, show your support, or save this post for later.</p>
      </div>

      <div className="q-post-page__post-wrap">
        <PromotionPreview idea={idea} promotion={promotion} />
      </div>

      <footer className="q-post-page__footer">
        <div className="q-post-page__footer-brand"><span>Q</span><strong>Quorlyth</strong></div>
        <p>Ideas move further when people move together.</p>
        <button type="button" onClick={() => nav('/idea/' + idea.id)}>Explore the original idea</button>
      </footer>
    </main>
  </div>
}
