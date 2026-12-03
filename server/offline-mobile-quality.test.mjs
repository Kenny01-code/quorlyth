import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const readSource = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('the offline connection notice is not mounted while the service worker remains enabled', async () => {
  const main = await readSource('src/main.tsx')
  assert.equal(main.includes('OfflineStatus'), false)
  assert.equal(main.includes('offline-status.css'), false)
  assert.ok(main.includes("navigator.serviceWorker.register('/sw.js')"))
})

test('the service worker precaches the app entry graph and caches lazy route assets on demand', async () => {
  const [vite, worker] = await Promise.all([
    readSource('vite.config.ts'),
    readSource('public/sw.js'),
  ])
  assert.ok(vite.includes("manifest: 'offline-manifest.json'"))
  assert.ok(worker.includes("const CACHE = 'quorlyth-shell-v4'"))
  assert.ok(worker.includes("fetch('/offline-manifest.json'"))
  assert.ok(worker.includes('entry.isEntry === true'))
  assert.ok(worker.includes('entry.file'))
  assert.ok(worker.includes('entry.css'))
  assert.ok(worker.includes('entry.assets'))
  assert.ok(worker.includes('entry.imports'))
  assert.ok(worker.includes('dynamicImports are downloaded and cached'))
  assert.ok(worker.includes('cache.put(path, asset)'))
  assert.ok(worker.includes("caches.match('/index.html')"))
  assert.ok(worker.includes("url.pathname.startsWith('/api/')"))
  execFileSync(process.execPath, ['--check', fileURLToPath(new URL('../public/sw.js', import.meta.url))])
})

test('regular chat snapshots are cached in IndexedDB by authenticated account and collection', async () => {
  const store = await readSource('src/data/supabase.ts')
  for (const collection of [
    'conversations', 'messages', 'chatReads', 'chatPreferences',
    'chatMessageEdits', 'chatMessageTombstones', 'chatMessageHides', 'chatMessageReactions',
  ]) assert.ok(store.includes("'" + collection + "'"), collection + ' is cached')
  assert.ok(store.includes('quorlyth-offline-v1'))
  assert.ok(store.includes('indexedDB.open'))
  assert.ok(store.includes("userId + ':' + collection"))
  assert.ok(store.includes('sb.auth.getSession()'))
  assert.ok(store.includes('remoteSnapshotLoaded = true'))
  assert.ok(store.includes('writeOfflineChatCollection'))
  assert.ok(store.includes('readOfflineChatCollection'))
})

test('offline workspace and chat sync failures do not replace cached views with warning banners', async () => {
  const [provider, messages] = await Promise.all([
    readSource('src/data/AppProvider.tsx'),
    readSource('src/screens/Messages.tsx'),
  ])
  assert.ok(provider.includes("typeof navigator === 'undefined' || navigator.onLine"))
  assert.ok(messages.includes("if (typeof navigator === 'undefined' || navigator.onLine) setError("))
})

test('Backup & Restore hero uses a full-width mobile copy row rather than a squeezed flex column', async () => {
  const css = await readSource('src/styles/backup-restore.css')
  assert.ok(css.includes('grid-template-areas:"mark copy live"'))
  assert.ok(css.includes('grid-template-areas:"mark live" "copy copy"'))
  assert.ok(css.includes('grid-column:1 / -1'))
  assert.ok(css.includes('max-width:none'))
  assert.ok(css.includes('word-break:normal'))
  assert.ok(css.includes('overflow-wrap:break-word'))
  assert.equal(css.includes('.q-backup-hero { flex-wrap:wrap'), false)
})

test('Growth trend labels use black ink and solid fills without replacing the green accent', async () => {
  const css = await readSource('src/styles/growth.css')
  assert.ok(css.includes('color:#171310 !important'))
  assert.ok(css.includes('background:#FFFCF6 !important'))
  assert.ok(css.includes('background:#39D98A !important'))
  assert.ok(css.includes('growth-trend-expand'))
  assert.ok(css.includes('growth-chart-modal__panel'))
})
