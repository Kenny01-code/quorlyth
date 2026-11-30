import { useEffect, useState } from 'react'

type ConnectionNotice = 'offline' | 'online' | null

export function OfflineStatus() {
  const [notice, setNotice] = useState<ConnectionNotice>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : null
  )
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    let hideTimer = 0
    let removeTimer = 0

    const present = (next: Exclude<ConnectionNotice, null>) => {
      window.clearTimeout(hideTimer)
      window.clearTimeout(removeTimer)
      setNotice(next)
      setLeaving(false)

      const visibleFor = next === 'offline' ? 3600 : 1800
      hideTimer = window.setTimeout(() => setLeaving(true), visibleFor)
      removeTimer = window.setTimeout(() => setNotice(null), visibleFor + 280)
    }

    const onOffline = () => present('offline')
    const onOnline = () => present('online')

    if (typeof navigator !== 'undefined' && !navigator.onLine) present('offline')
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)

    return () => {
      window.clearTimeout(hideTimer)
      window.clearTimeout(removeTimer)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  if (!notice) return null

  return (
    <div
      className={`q-offline-status${leaving ? ' is-leaving' : ''}`}
      data-state={notice}
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span className="q-offline-status__signal" aria-hidden="true"><i /></span>
      <span className="q-offline-status__copy">
        <strong>{notice === 'offline' ? 'Offline mode' : 'Back online'}</strong>
        <small>{notice === 'offline'
          ? 'Saved workspace content is still available.'
          : 'Your connection has been restored.'}</small>
      </span>
    </div>
  )
}
