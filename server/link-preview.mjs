import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import http from 'node:http'
import https from 'node:https'

const MAX_URL_LENGTH = 2048
const MAX_HTML_BYTES = 512 * 1024
const REQUEST_TIMEOUT_MS = 6500
const MAX_REDIRECTS = 3
const CACHE_TTL_MS = 5 * 60 * 1000
const RATE_WINDOW_MS = 60 * 1000
const RATE_LIMIT = 45
const previewCache = new Map()
const rateBuckets = new Map()

function fail(status, message) {
  const error = new Error(message)
  error.status = status
  return error
}

function ipv4Number(address) {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some(value => !Number.isInteger(value) || value < 0 || value > 255)) return null
  return (((parts[0] * 256 + parts[1]) * 256 + parts[2]) * 256 + parts[3]) >>> 0
}

function inIpv4Range(address, base, prefix) {
  const value = ipv4Number(address)
  const network = ipv4Number(base)
  if (value === null || network === null) return false
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  return (value & mask) === (network & mask)
}

export function isPublicIp(address) {
  const family = isIP(String(address || '').split('%')[0])
  if (family === 4) {
    const blocked = [
      ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
      ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
      ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
      ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
      ['224.0.0.0', 4], ['240.0.0.0', 4],
    ]
    return !blocked.some(([base, prefix]) => inIpv4Range(address, base, prefix))
  }
  if (family === 6) {
    const value = String(address).toLowerCase().split('%')[0]
    // Accept global unicast (2000::/3) only.
    if (!/^[23]/.test(value)) return false
    if (value.startsWith('2001:db8:') || value === '2001:db8' || value.startsWith('2001:0:') || value.startsWith('2002:')) return false
    return true
  }
  return false
}

export function normalizePreviewUrl(input) {
  if (typeof input !== 'string' || !input.trim() || input.length > MAX_URL_LENGTH) {
    throw fail(400, 'Enter a valid website URL to preview.')
  }
  let url
  try { url = new URL(input.trim()) } catch { throw fail(400, 'Enter a valid website URL to preview.') }
  if (!['http:', 'https:'].includes(url.protocol)) throw fail(400, 'Only HTTP and HTTPS links can be previewed.')
  if (url.username || url.password) throw fail(400, 'Links containing sign-in credentials cannot be previewed.')
  if (url.port && !((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80'))) {
    throw fail(400, 'Custom network ports cannot be previewed.')
  }
  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw fail(400, 'Private and local network addresses cannot be previewed.')
  }
  const literalAddress = hostname.replace(/^\\[|\\]$/g, '')
  if (isIP(literalAddress) && !isPublicIp(literalAddress)) {
    throw fail(400, 'Private or restricted network addresses cannot be previewed.')
  }
  url.hash = ''
  return url
}

async function resolvePublicAddress(hostname) {
  const literalFamily = isIP(hostname)
  let records
  try {
    records = literalFamily
      ? [{ address: hostname, family: literalFamily }]
      : await lookup(hostname, { all: true, verbatim: true })
  } catch {
    throw fail(502, 'The website address could not be resolved.')
  }
  if (!records.length || records.some(record => !isPublicIp(record.address))) {
    throw fail(400, 'Private or restricted network addresses cannot be previewed.')
  }
  return records[0]
}

function requestHtml(url, address) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http
    let settled = false
    const finish = (error, result) => {
      if (settled) return
      settled = true
      error ? reject(error) : resolve(result)
    }
    const request = transport.request({
      protocol: url.protocol,
      hostname: url.hostname.replace(/^\[|\]$/g, ''),
      port: url.port || (url.protocol === 'https:' ? 443 : 80),
      method: 'GET',
      path: url.pathname + url.search,
      agent: false,
      servername: url.protocol === 'https:' && !isIP(url.hostname.replace(/^\[|\]$/g, '')) ? url.hostname : undefined,
      lookup: (_hostname, options, callback) => {
        const done = typeof options === 'function' ? options : callback
        done(null, address.address, address.family || isIP(address.address))
      },
      headers: {
        Host: url.host,
        'User-Agent': 'QuorlythLinkPreview/1.0 (+https://quorlyth.vercel.app)',
        Accept: 'text/html,application/xhtml+xml;q=0.9',
        'Accept-Encoding': 'identity',
      },
    }, response => {
      const status = response.statusCode || 0
      if (status >= 300 && status < 400 && response.headers.location) {
        const location = response.headers.location
        response.resume()
        finish(null, { redirect: location })
        return
      }
      if (status < 200 || status >= 300) {
        response.resume()
        finish(fail(502, status === 403 || status === 429
          ? 'This website limits automated previews.'
          : 'The website did not provide a preview.'))
        return
      }
      const contentType = String(response.headers['content-type'] || '').toLowerCase()
      if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
        response.resume()
        finish(fail(415, 'This link does not point to a web page that can be previewed.'))
        return
      }
      const contentLength = Number(response.headers['content-length'] || 0)
      if (contentLength > MAX_HTML_BYTES) {
        response.resume()
        finish(fail(413, 'This web page is too large to preview.'))
        return
      }
      const contentEncoding = String(response.headers['content-encoding'] || 'identity').toLowerCase()
      if (contentEncoding !== 'identity') {
        response.resume()
        finish(fail(415, 'This website uses an unsupported preview format.'))
        return
      }
      const chunks = []
      let size = 0
      response.on('data', chunk => {
        size += chunk.length
        if (size > MAX_HTML_BYTES) {
          response.destroy()
          finish(fail(413, 'This web page is too large to preview.'))
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => finish(null, { html: Buffer.concat(chunks).toString('utf8') }))
      response.on('error', error => finish(error))
      response.on('aborted', () => finish(fail(502, 'The website closed the preview request early.')))
    })
    request.setTimeout(REQUEST_TIMEOUT_MS, () => request.destroy(fail(504, 'The website took too long to respond.')))
    request.on('error', error => finish(error))
    request.end()
  })
}

async function fetchPage(url, redirects = 0) {
  const address = await resolvePublicAddress(url.hostname.replace(/^\[|\]$/g, ''))
  const result = await requestHtml(url, address)
  if (!result.redirect) return { html: result.html, finalUrl: url }
  if (redirects >= MAX_REDIRECTS) throw fail(502, 'This website redirected too many times to preview.')
  const next = normalizePreviewUrl(new URL(result.redirect, url).href)
  return fetchPage(next, redirects + 1)
}

function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, code) => {
      const point = Number(code)
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => {
      const point = parseInt(code, 16)
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
    })
    .replace(/\s+/g, ' ')
    .trim()
}

function attribute(tag, name) {
  const match = tag.match(new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))', 'i'))
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : ''
}
function clipped(value, max) {
  return decodeEntities(value).slice(0, max)
}

export function parseOpenGraph(html, pageUrl) {
  const metadata = {}
  const metaTags = String(html || '').match(/<meta\b[^>]*>/gi) || []
  for (const tag of metaTags) {
    const key = (attribute(tag, 'property') || attribute(tag, 'name') || attribute(tag, 'itemprop')).toLowerCase()
    const value = attribute(tag, 'content')
    if (key && value && !metadata[key]) metadata[key] = value
  }
  const titleTag = String(html || '').match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''
  const title = clipped(metadata['og:title'] || metadata['twitter:title'] || titleTag || pageUrl.hostname, 180)
  const description = clipped(metadata['og:description'] || metadata['twitter:description'] || metadata.description || '', 320)
  const siteName = clipped(metadata['og:site_name'] || pageUrl.hostname.replace(/^www\./i, ''), 90)
  let image = ''
  const rawImage = metadata['og:image:secure_url'] || metadata['og:image'] || metadata['twitter:image'] || ''
  if (rawImage) {
    try {
      const candidate = new URL(rawImage, pageUrl)
      if (candidate.protocol === 'https:' && !candidate.username && !candidate.password && candidate.href.length <= MAX_URL_LENGTH) image = candidate.href
    } catch {}
  }
  return { url: pageUrl.href, title, description, siteName, image }
}

export function extractUrlsFromText(text, limit = 3) {
  const seen = new Set()
  const matches = String(text || '').match(/https?:\/\/[^\s<>"'\`]+/gi) || []
  for (const match of matches) {
    const candidate = match.replace(/[.,!?;:)}\]]+$/g, '')
    if (candidate.length > MAX_URL_LENGTH) continue
    try {
      const url = normalizePreviewUrl(candidate)
      seen.add(url.href)
      if (seen.size >= limit) break
    } catch {}
  }
  return [...seen]
}

function rateLimit(key) {
  const now = Date.now()
  let bucket = rateBuckets.get(key)
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    bucket = { startedAt: now, count: 0 }
    rateBuckets.set(key, bucket)
  }
  bucket.count += 1
  if (bucket.count > RATE_LIMIT) throw fail(429, 'Too many link previews. Try again shortly.')
  if (rateBuckets.size > 2000) {
    for (const [bucketKey, item] of rateBuckets) if (now - item.startedAt >= RATE_WINDOW_MS) rateBuckets.delete(bucketKey)
  }
}

function send(res, status, payload) {
  res.statusCode = status
  res.setHeader?.('Content-Type', 'application/json; charset=utf-8')
  res.setHeader?.('X-Content-Type-Options', 'nosniff')
  res.end(JSON.stringify(payload))
}

export async function linkPreview(req, res) {
  if (req.method !== 'GET') {
    res.setHeader?.('Allow', 'GET')
    send(res, 405, { error: 'Use GET to request a link preview.' })
    return
  }
  try {
    const requestUrl = new URL(req.url || '/', 'https://' + (req.headers?.host || 'quorlyth.vercel.app'))
    const raw = req.query?.url || requestUrl.searchParams.get('url')
    const url = normalizePreviewUrl(String(raw || ''))
    const cached = previewCache.get(url.href)
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      res.setHeader?.('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
      send(res, 200, cached.data)
      return
    }
    const forwarded = req.headers?.['x-vercel-forwarded-for'] || req.headers?.['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown'
    const clientKey = String(forwarded).split(',')[0].trim().slice(0, 120) || 'unknown'
    rateLimit(clientKey)
    const { html, finalUrl } = await fetchPage(url)
    const data = parseOpenGraph(html, finalUrl)
    if (data.image) {
      try { await resolvePublicAddress(new URL(data.image).hostname.replace(/^\[|\]$/g, '')) }
      catch { data.image = '' }
    }
    previewCache.set(url.href, { at: Date.now(), data })
    if (previewCache.size > 500) previewCache.delete(previewCache.keys().next().value)
    res.setHeader?.('Cache-Control', 'public, max-age=300, stale-while-revalidate=600')
    send(res, 200, data)
  } catch (error) {
    const status = Number(error?.status) || 502
    send(res, status, { error: String(error.message || 'Preview could not be loaded.') })
  }
}
