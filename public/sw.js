const CACHE = 'quorlyth-shell-v4'
const SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/quorlyth-logo.svg']
const ASSET_PATTERN = /\.(?:m?js|css|svg|png|jpe?g|webp|gif|avif|ico|woff2?|ttf|otf)$/i

function localAssetPath(file) {
  if (typeof file !== 'string' || file.startsWith('//') || /^https?:/i.test(file)) return null
  const url = new URL(file.startsWith('/') ? file : '/' + file, self.location.origin)
  return url.origin === self.location.origin ? url.pathname + url.search : null
}

function collectEntryAssets(manifest) {
  const assets = new Set()
  const visited = new Set()

  const addEntry = key => {
    if (typeof key !== 'string' || visited.has(key)) return
    visited.add(key)
    const entry = manifest[key]
    if (!entry || typeof entry !== 'object') return

    for (const file of [entry.file, ...(entry.css || []), ...(entry.assets || [])]) {
      const path = localAssetPath(file)
      if (path && ASSET_PATTERN.test(new URL(path, self.location.origin).pathname)) assets.add(path)
    }

    // Follow static imports only. dynamicImports are downloaded and cached
    // when the visitor actually opens that feature.
    for (const imported of entry.imports || []) addEntry(imported)
  }

  for (const [key, entry] of Object.entries(manifest || {})) {
    if (entry && entry.isEntry === true) addEntry(key)
  }
  return [...assets]
}

async function precacheBuildAssets(cache) {
  await cache.addAll(SHELL)
  try {
    const response = await fetch('/offline-manifest.json', { cache: 'no-cache' })
    if (!response.ok) return
    const manifest = await response.json()
    const paths = collectEntryAssets(manifest)
    for (let index = 0; index < paths.length; index += 8) {
      await Promise.all(paths.slice(index, index + 8).map(async path => {
        try {
          const asset = await fetch(path, { cache: 'no-cache' })
          if (asset.ok && asset.type !== 'opaque') await cache.put(path, asset)
        } catch {
          // An optional asset failure must not prevent the core shell installing.
        }
      }))
    }
  } catch {
    // Keep the core HTML shell installable even if optional manifest precaching fails.
  }
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(precacheBuildAssets)
      .then(() => self.skipWaiting())
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => key.startsWith('quorlyth-shell-') && key !== CACHE).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  )
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request)
        if (!response.ok) return response
        const cache = await caches.open(CACHE)
        await cache.put('/index.html', response.clone())
        return response
      } catch {
        return (await caches.match(request)) || (await caches.match('/index.html')) || Response.error()
      }
    })())
    return
  }

  if (ASSET_PATTERN.test(url.pathname) || url.pathname === '/manifest.webmanifest') {
    const refresh = fetch(request).then(async response => {
      if (response.ok && response.type !== 'opaque') {
        const cache = await caches.open(CACHE)
        await cache.put(request, response.clone())
      }
      return response
    })
    // Extend the fetch event before the first await; return cached assets immediately.
    event.waitUntil(refresh.catch(() => undefined))
    event.respondWith((async () => {
      const cached = await caches.match(request)
      if (cached) return cached
      return refresh.catch(async () => (await caches.match(request)) || Response.error())
    })())
  }
})
