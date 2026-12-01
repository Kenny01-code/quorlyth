import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const readSource = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('the offline connection notice is not mounted while the service worker remains enabled', async () => {
  const main = await readSource('src/main.tsx')
  assert.doesNotMatch(main, /OfflineStatus|offline-status\\.css/)
  assert.match(main, /navigator\\.serviceWorker\\.register\\('\\/sw\\.js'\\)/)
})

test('Vite emits a public manifest and the worker precaches all built route assets', async () => {
  const [vite, worker] = await Promise.all([
    readSource('vite.config.ts'),
    readSource('public/sw.js'),
  ])
  assert.match(vite, /manifest:\\s*'offline-manifest\\.json'/)
  assert.match(worker, /quorlyth-shell-v3/)
  assert.match(worker, /fetch\\('\\/offline-manifest\\.json'/)
  assert.match(worker, /entry\\.file/)
  assert.match(worker, /entry\\.css/)
  assert.match(worker, /entry\\.assets/)
  assert.match(worker, /cache\\.put\\(path, asset\\)/)
  assert.match(worker, /caches\\.match\\('\\/index\\.html'\\)/)
  assert.match(worker, /url\\.pathname\\.startsWith\\('\\/api\\/'\\)/)
})

test('regular chat snapshots are cached in IndexedDB by authenticated account and collection', async () => {
  const store = await readSource('src/data/supabase.ts')
  for (const collection of [
    'conversations', 'messages', 'chatReads', 'chatPreferences',
    'chatMessageEdits', 'chatMessageTombstones', 'chatMessageHides', 'chatMessageReactions',
  ]) assert.ok(store.includes("'" + collection + "'"), collection + ' is cached')
  assert.match(store, /quorlyth-offline-v1/)
  assert.match(store, /indexedDB\\.open/)
  assert.match(store, /userId \\+ ':' \\+ collection/)
  assert.match(store, /sb\\.auth\\.getSession\\(\\)/)
  assert.match(store, /remoteSnapshotLoaded = true/)
  assert.match(store, /writeOfflineChatCollection/)
  assert.match(store, /readOfflineChatCollection/)
})

test('offline workspace and chat sync failures do not replace cached views with warning banners', async () => {
  const [provider, messages] = await Promise.all([
    readSource('src/data/AppProvider.tsx'),
    readSource('src/screens/Messages.tsx'),
  ])
  assert.match(provider, /typeof navigator === 'undefined' \\|\\| navigator\\.onLine/)
  assert.match(messages, /if \\(typeof navigator === 'undefined' \\|\\| navigator\\.onLine\\) setError/)
})

test('Backup & Restore hero uses a full-width mobile copy row rather than a squeezed flex column', async () => {
  const css = await readSource('src/styles/backup-restore.css')
  assert.match(css, /grid-template-areas:"mark copy live"/)
  assert.match(css, /grid-template-areas:"mark live" "copy copy"/)
  assert.match(css, /grid-column:1 \\/ -1/)
  assert.match(css, /max-width:none/)
  assert.match(css, /word-break:normal/)
  assert.match(css, /overflow-wrap:break-word/)
  assert.doesNotMatch(css, /\.q-backup-hero \\{ flex-wrap:wrap/)
})

test('Growth trend labels use black ink and solid fills without replacing the green accent', async () => {
  const css = await readSource('src/styles/growth.css')
  assert.match(css, /color:#171310 !important/)
  assert.match(css, /background:#FFFCF6 !important/)
  assert.match(css, /background:#39D98A !important/)
  assert.match(css, /growth-trend-expand/)
  assert.match(css, /growth-chart-modal__panel/)
})
