import { useEffect, useMemo, useState } from 'react'
import '../styles/link-preview.css'

type LinkPreviewData = { url: string; title: string; description: string; siteName: string; image: string }
type PreviewState = { status: 'loading' | 'error'; data: null } | { status: 'ready'; data: LinkPreviewData }

function safePreviewUrl(value: string) {
  try {
    const url = new URL(value.trim())
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) return ''
    if (url.port && !((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80'))) return ''
    url.hash = ''
    return url.href
  } catch { return '' }
}

export function extractLinkPreviewUrls(text: string, limit = 3): string[] {
  const matches = String(text || '').match(/https?:\/\/[^\s<>"']+/gi) || []
  const unique = new Set<string>()
  for (const value of matches) {
    const candidate = value.replace(/[.,!?;:)\]}]+$/g, '')
    const url = safePreviewUrl(candidate)
    if (url) unique.add(url)
    if (unique.size >= limit) break
  }
  return [...unique]
}

export function LinkPreviewCard({ url: rawUrl, compact = false }: { url: string; compact?: boolean }) {
  const url = useMemo(() => safePreviewUrl(rawUrl), [rawUrl])
  const [state, setState] = useState<PreviewState>({ status: 'loading', data: null })
  useEffect(() => {
    if (!url) { setState({ status: 'error', data: null }); return }
    const controller = new AbortController()
    setState({ status: 'loading', data: null })
    const timer = window.setTimeout(() => {
      void fetch('/api/link-preview?url=' + encodeURIComponent(url), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      }).then(async response => {
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : 'Preview unavailable.')
        const data = payload as LinkPreviewData
        if (!data || typeof data.title !== 'string' || typeof data.url !== 'string') throw new Error('Preview metadata is incomplete.')
        if (!controller.signal.aborted) setState({ status: 'ready', data })
      }).catch(() => { if (!controller.signal.aborted) setState({ status: 'error', data: null }) })
    }, 240)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [url])

  if (!url) return null
  const host = (() => { try { return new URL(url).hostname.replace(/^www\./i, '') } catch { return 'Website link' } })()
  const data = state.status === 'ready' ? state.data : null
  const title = data?.title || host
  const description = data?.description || (state.status === 'loading' ? 'Fetching a preview…' : 'Open this link to view the original page.')
  const siteName = data?.siteName || host
  return <a className={'q-link-preview' + (compact ? ' q-link-preview--compact' : '') + (state.status === 'loading' ? ' is-loading' : '')}
    href={url} target="_blank" rel="noopener noreferrer nofollow" aria-label={'Open ' + title + ' in a new tab'}>
    {data?.image
      ? <img className="q-link-preview__image" src={data.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event => { event.currentTarget.style.display = 'none' }} />
      : <span className="q-link-preview__placeholder" aria-hidden="true"><span>{host.slice(0, 1).toUpperCase()}</span></span>}
    <span className="q-link-preview__copy"><strong>{title}</strong><span className="q-link-preview__site">{siteName}</span><small>{description}</small><span className="q-link-preview__url">{state.status === 'loading' ? 'Loading link preview' : host}</span></span>
  </a>
}

export function LinkPreviewList({ text, compact = false, limit = 3 }: { text: string; compact?: boolean; limit?: number }) {
  const urls = useMemo(() => extractLinkPreviewUrls(text, limit), [text, limit])
  if (!urls.length) return null
  return <div className="q-link-preview-list" aria-label="Link previews">{urls.map(url => <LinkPreviewCard key={url} url={url} compact={compact} />)}</div>
}
