import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Icon } from '../lib/Icon'
import { Logo } from '../lib/Logo'
import { useApp } from '../data/AppProvider'
import { cn } from '../lib/util'
import { Av } from './ui'

const ITEMS: { path: string; label: string; icon: string; owner?: boolean; communityOwner?: boolean; platformOwnerOnly?: boolean; platformAdminOnly?: boolean; guest?: boolean }[] = [
  { path: '/', label: 'Home', icon: 'audience' },
  { path: '/architecture', label: 'How it works', icon: 'info' },
  { path: '/demo', label: 'Try demo', icon: 'spark', guest: true },
  { path: '/signin', label: 'Sign in', icon: 'private', guest: true },
  { path: '/dashboard', label: 'Dashboard', icon: 'home' },
  { path: '/access', label: 'Request access', icon: 'invite', guest: true },
  { path: '/analytics', label: 'Analytics', icon: 'insight' },
  { path: '/growth', label: 'Growth', icon: 'timeline', platformAdminOnly: true },
  { path: '/communities', label: 'Communities', icon: 'community' },
  { path: '/queue', label: 'Review queue', icon: 'queue', owner: true },
  { path: '/work', label: 'Work', icon: 'collab' },
  { path: '/automations', label: 'Automations', icon: 'timeline' },
  { path: '/promote', label: 'Promote', icon: 'promote', owner: true },
  { path: '/settings', label: 'Settings', icon: 'settings' },
  { path: '/me', label: 'My space', icon: 'member' },
  { path: '/database', label: 'Database', icon: 'db', owner: true, platformOwnerOnly: true },
]

const preloadedRoutes = new Set<string>()

function preloadRoute(path: string) {
  // Warm a route chunk on hover/focus so navigation does not start downloading after the click.
  const normalized = path.startsWith('/communities/') ? '/communities'
    : path.startsWith('/collaboration/') ? '/collaboration'
    : path.startsWith('/workspaces/') ? '/workspaces'
    : path.startsWith('/me/') ? '/me'
    : path.startsWith('/idea/') ? '/idea'
    : path === '/request-access' ? '/access'
    : path
  const loaders: Record<string, () => Promise<unknown>> = {
    '/': () => import('../screens/Landing'),
    '/architecture': () => import('../screens/Architecture'),
    '/dashboard': () => import('../screens/Dashboard'),
    '/access': () => import('../screens/Access'),
    '/analytics': () => import('../screens/Analytics'),
    '/growth': () => import('../screens/Growth'),
    '/communities': () => import('../screens/Communities'),
    '/queue': () => import('../screens/Queue'),
    '/work': () => import('../screens/Work'),
    '/projects': () => import('../screens/Projects'),
    '/workspaces': () => import('../screens/StandaloneWorkspaces'),
    '/automations': () => import('../screens/Automations'),
    '/collaborations': () => import('../screens/Collaborations'),
    '/collaboration': () => import('../screens/Collaborations'),
    '/promote': () => import('../screens/Promote'),
    '/settings': () => import('../screens/Settings'),
    '/me': () => import('../screens/Me'),
    '/idea': () => import('../screens/IdeaPage'),
    '/onboarding': () => import('../screens/Onboarding'),
    '/database': () => import('../screens/Database'),
    '/signin': () => import('../screens/SignIn'),
    '/demo': () => import('../screens/Dashboard'),
  }
  const loader = loaders[normalized] || loaders[path]
  const key = normalized || path
  if (!loader || preloadedRoutes.has(key)) return
  preloadedRoutes.add(key)
  try {
    void loader().catch(() => { preloadedRoutes.delete(key) })
  } catch {
    preloadedRoutes.delete(key)
  }
}
export function Nav({ onSearch, onBell, unread, pendingRequests, unreadRequests, accessSent, demo, onDemo, onReplay, loading = false }: { onSearch: () => void; onBell: () => void; unread: number; pendingRequests: number; unreadRequests: number; accessSent: boolean; demo: boolean; onDemo: () => void; onReplay: () => void; loading?: boolean }) {
  const nav = useNavigate()
  const loc = useLocation()
  const app = useApp()
  const { me, owner, platformOwner, platformAdmin } = app
  const communityOwner = useMemo(() => !!me && app.data.communities.some(community =>
    community.ownerId ? community.ownerId === me.id
      : community.createdBy ? community.createdBy === me.id
        : platformOwner
  ), [me?.id, app.data.communities, platformOwner])
  const ownedCommunityIds = useMemo(() => new Set(
    app.data.communities.filter(community => community.ownerId
      ? community.ownerId === me?.id
      : community.createdBy
        ? community.createdBy === me?.id
        : platformOwner
    ).map(community => community.id)
  ), [me?.id, app.data.communities, platformOwner])
  const acceptedIdeaIds = useMemo(() => new Set(
    app.data.volunteers.filter(item => item.applicantId === me?.id && item.status === 'accepted').map(item => item.ideaId)
  ), [me?.id, app.data.volunteers])
  const workspaceManager = owner || communityOwner
  const hasAccessibleProject = useMemo(() => !!me && app.data.ideas.some(idea => {
    const relevant = ownedCommunityIds.has(idea.cid) || idea.authorId === me.id || acceptedIdeaIds.has(idea.id)
    const status = app.data.reviews[idea.id]?.status || app.data.outcomes[idea.id]?.status
    return relevant && (!!app.data.projects[idea.id] || status === 'selected' || status === 'promoted')
  }), [me?.id, app.data.ideas, app.data.projects, app.data.reviews, app.data.outcomes, ownedCommunityIds, acceptedIdeaIds])
  const main = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLElement>(null)
  const navRoot = useRef<HTMLDivElement>(null)
  const menuTriggerRef = useRef<HTMLButtonElement>(null)
  const menuPanelRef = useRef<HTMLDivElement>(null)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const active = (p: string) => p === '/' ? loc.pathname === '/' : loc.pathname === p || loc.pathname.startsWith(p + '/')
  const visibleItems = ITEMS.filter(i => {
    if (me && (!app.dataReady || !app.platformRolesReady)) return false
    if (i.platformAdminOnly) return !!platformAdmin && !demo
    if (i.platformOwnerOnly) return !!platformOwner && !demo
    if (i.path === '/access' && me && app.data.decisions[me.id]?.status === 'approved' && !accessSent) return false
    if (demo) return !i.guest && (!i.owner || workspaceManager) && (!i.communityOwner || workspaceManager)
    if (me) return !i.guest && (!i.owner || workspaceManager) && (!i.communityOwner || workspaceManager)
    return ['/', '/architecture', '/demo', '/signin', '/access'].includes(i.path)
  })
  const currentNavItem = visibleItems.find(item => active(item.path)) || ITEMS.find(item => active(item.path))

  useEffect(() => { setMobileMenuOpen(false) }, [loc.pathname])

  useEffect(() => {
    if (!mobileMenuOpen) return
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!navRoot.current?.contains(event.target as Node)) setMobileMenuOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false)
        menuTriggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOnOutsidePress)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePress)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    const m = main.current!, w = wrap.current!, th = thumb.current!
    let tm = 0, initialMeasure = 0, dragging = false, moved = false, sx = 0, s0 = 0
    const upd = () => {
      const maxScroll = Math.max(0, m.scrollWidth - m.clientWidth)
      const overflowing = maxScroll > 2
      w.classList.toggle('ov', overflowing)
      if (!overflowing) {
        th.style.width = '0%'
        th.style.transform = 'translateX(0)'
        return
      }
      const thumbRatio = Math.min(1, m.clientWidth / m.scrollWidth)
      const trackWidth = th.parentElement?.clientWidth || w.clientWidth
      const thumbWidth = thumbRatio * trackWidth
      const travel = Math.max(0, trackWidth - thumbWidth)
      const progress = Math.max(0, Math.min(1, m.scrollLeft / maxScroll))
      th.style.width = (thumbRatio * 100) + '%'
      th.style.transform = `translateX(${progress * travel}px)`
    }
    const onScroll = () => {
      upd()
      w.classList.add('sc')
      window.clearTimeout(tm)
      tm = window.setTimeout(() => w.classList.remove('sc'), 1100)
    }
    const wheel = (e: WheelEvent) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && m.scrollWidth > m.clientWidth) { e.preventDefault(); m.scrollLeft += e.deltaY } }
    const down = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; dragging = true; moved = false; sx = e.clientX; s0 = m.scrollLeft }
    const move = (e: PointerEvent) => { if (!dragging) return; const d = e.clientX - sx; if (Math.abs(d) > 5) moved = true; m.scrollLeft = s0 - d }
    const up = () => { dragging = false }
    const click = (e: MouseEvent) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false } }
    m.addEventListener('scroll', onScroll, { passive: true }); m.addEventListener('wheel', wheel, { passive: false }); m.addEventListener('pointerdown', down)
    addEventListener('pointermove', move); addEventListener('pointerup', up); m.addEventListener('click', click, true); addEventListener('resize', upd)
    const ro = 'ResizeObserver' in window ? new ResizeObserver(upd) : null; ro?.observe(m.parentElement!)
    initialMeasure = window.setTimeout(upd, 60)
    return () => { window.clearTimeout(initialMeasure); window.clearTimeout(tm); m.removeEventListener('scroll', onScroll); m.removeEventListener('wheel', wheel); m.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); m.removeEventListener('click', click, true); removeEventListener('resize', upd); ro?.disconnect() }
  }, [])

  useEffect(() => {
    const a = main.current?.querySelector('.on') as HTMLElement | null
    if (a && main.current) { const l = a.offsetLeft - main.current.clientWidth / 2 + a.offsetWidth / 2; if (main.current.scrollTo) main.current.scrollTo({ left: l, behavior: 'smooth' }); else main.current.scrollLeft = l }
  }, [loc.pathname, owner])

  const openDestinationMenu = () => setMobileMenuOpen(open => !open)

  const goToItem = (item: typeof ITEMS[number]) => {
    setMobileMenuOpen(false)
    if (item.path === '/demo') onDemo()
    else nav(item.path === '/settings' && unreadRequests ? '/settings?tab=requests' : item.path)
  }

  return (
    <div ref={navRoot} className="nav-shell">
      <nav className="glass" id="nav" aria-label="Main navigation" data-auth-state={me ? "signed-in" : "signed-out"} data-loading={loading ? "true" : "false"} aria-busy={loading || (!!me && (!app.dataReady || !app.platformRolesReady))}>
      <button className="lgb" onClick={onReplay} disabled={loading} title="Replay intro" aria-label="Replay Quorlyth introduction"><Logo size={26} breathe /></button>
      <b className="nav-wordmark">{'QUORLYTH'.split('').map((c, i) => <span key={i} style={{ ['--word-index' as any]: i }}>{c}</span>)}</b>
      <div className={cn('navwrap', mobileMenuOpen && 'is-mobile-open')} ref={wrap}>
        <div className="navmain" id="nav-primary-links" ref={main}>
          {loading ? (
            <>
              <span className="nav-loading-pill nav-loading-pill-home" />
              <span className="nav-loading-pill nav-loading-pill-wide" />
              <span className="nav-loading-pill nav-loading-pill-medium" />
              <span className="nav-loading-pill nav-loading-pill-short" />
            </>
          ) : visibleItems.map(i => {
            const navLabel = i.label
            return (
            <button key={i.path} className={cn('nav-item', 'nav-item-' + (i.path.slice(1).replace(/[^a-z0-9]+/g, '-') || 'home'), active(i.path) && 'on')} onPointerEnter={() => preloadRoute(i.path)} onPointerDown={() => preloadRoute(i.path)} onFocus={() => preloadRoute(i.path)} onClick={() => { setMobileMenuOpen(false); if (i.path === '/demo') onDemo(); else nav(i.path === '/settings' && unreadRequests ? '/settings?tab=requests' : i.path) }} aria-current={active(i.path) ? 'page' : undefined} title={navLabel} aria-label={i.path === '/settings' && pendingRequests ? `${navLabel}, ${pendingRequests} pending access requests` : i.path === '/access' && accessSent ? `${navLabel}, request sent` : navLabel} style={{ position: 'relative' }}>
              <Icon name={i.icon} size={18} /><span>{navLabel}</span>
              {i.path === '/settings' && pendingRequests > 0 && <b className={cn('nav-count', unreadRequests > 0 && 'pulse')}>{pendingRequests > 9 ? '9+' : pendingRequests}</b>}
              {i.path === '/access' && accessSent && <b className="nav-count sent">Sent</b>}
            </button>
            )
          })}
        </div>
        <div className="nsl"><i ref={thumb} /></div>
      </div>
      <button
        ref={menuTriggerRef}
        type="button"
        className={cn('nav-mobile-current', mobileMenuOpen && 'is-open')}
        aria-haspopup="true"
        aria-expanded={mobileMenuOpen}
        aria-controls="nav-destination-menu"
        aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        title="Open navigation menu"
        onClick={openDestinationMenu}
        onKeyDown={event => {
          if (event.key === 'ArrowDown') {
            event.preventDefault()
            menuPanelRef.current?.querySelector<HTMLButtonElement>('.nav-mobile-item')?.focus()
          }
        }}
      >
        <span className="nav-mobile-current__icon"><Icon name="menu" size={19} /></span>
        <span className="nav-mobile-current__label">Menu</span>
        <strong>{currentNavItem?.label || 'Navigate'}</strong>
        <Icon className="nav-mobile-current__chevron" name={mobileMenuOpen ? 'chevron-up' : 'chevron-down'} size={16} />
      </button>
      <div className="navend">
        {loading ? (
          <div className="nav-loading-end" aria-hidden="true">
            <span className="nav-loading-control nav-loading-bell" />
            <span className="nav-loading-control nav-loading-search" />
            <span className="nav-loading-control nav-loading-avatar" />
          </div>
        ) : (
          <>
            <button className="bl" onClick={onBell} title="Notifications" aria-label="Notifications" style={{ position: 'relative' }}>
              <Icon name="bell" size={18} />{unread > 0 && <b className="bdg pulse">{unread > 9 ? '9+' : unread}</b>}
            </button>
            <button className="srch" onClick={onSearch} title="Search (Ctrl K)" aria-label="Search Quorlyth (Control K)"><Icon name="search" size={18} /><span>Search</span><kbd>Ctrl K</kbd></button>
            <button className="navav" onClick={() => nav(me ? '/me/' + me.id : '/signin')} title={me ? 'View my profile' : 'Sign in'} aria-label={me ? 'View my profile' : 'Sign in'}>
              {me ? <><Av id={me.id} size={34} /><i className="ring" /></> : <Icon name="private" size={18} />}
            </button>
          </>
        )}
      </div>
      </nav>
      <div
        className="nav-mobile-panel"
        ref={menuPanelRef}
        id="nav-destination-menu"
        aria-label="Quorlyth navigation destinations"
        role="group"
        hidden={!mobileMenuOpen}
      >
        {visibleItems.map(item => (
          <button
            key={item.path}
            type="button"
            className={cn('nav-mobile-item', active(item.path) && 'on')}
            onPointerEnter={() => preloadRoute(item.path)}
            onFocus={() => preloadRoute(item.path)}
            onClick={() => goToItem(item)}
            aria-current={active(item.path) ? 'page' : undefined}
          >
            <Icon name={item.icon} size={17} />
            <span>{item.label}</span>
            {item.path === '/settings' && pendingRequests > 0 && <b className="nav-count">{pendingRequests > 9 ? '9+' : pendingRequests}</b>}
            {item.path === '/access' && accessSent && <small>Sent</small>}
          </button>
        ))}
      </div>
    </div>
  )
}
