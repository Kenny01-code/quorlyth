import { FormEvent, useEffect, useState } from 'react'
import { useApp } from '../data/AppProvider'
import { automationConnectionRequest, loadAutomationApiConnections, type AutomationApiConnection } from '../lib/automationConnections'

export function AutomationConnections({ onChange }: { onChange?: (connections: AutomationApiConnection[]) => void }) {
  const app = useApp()
  const [connections, setConnections] = useState<AutomationApiConnection[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [authMode, setAuthMode] = useState<'bearer' | 'api-key'>('bearer')
  const [headerName, setHeaderName] = useState('X-API-Key')
  const [secret, setSecret] = useState('')
  const [authPrefix, setAuthPrefix] = useState('')

  async function refresh() {
    if (app.backend?.auth.mode !== 'supabase') {
      setConnections([])
      setLoading(false)
      return
    }
    try {
      const result = await loadAutomationApiConnections(app.backend)
      setConnections(result.connections || [])
      onChange?.(result.connections || [])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load your connected apps.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh() }, [app.backend, app.me?.id])

  function chooseAuthMode(value: 'bearer' | 'api-key') {
    setAuthMode(value)
    if (value === 'bearer') {
      setHeaderName('Authorization')
      setAuthPrefix('Bearer ')
    } else {
      setHeaderName('X-API-Key')
      setAuthPrefix('')
    }
  }

  async function saveConnection(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || !baseUrl.trim() || !secret.trim()) {
      setError('Add a name, API address and secret key to continue.')
      return
    }
    setBusy('save')
    setError('')
    setNotice('')
    try {
      await automationConnectionRequest(app.backend, {
        action: 'create',
        name: name.trim(),
        baseUrl: baseUrl.trim(),
        authHeaderName: authMode === 'bearer' ? 'Authorization' : headerName.trim(),
        authPrefix: authMode === 'bearer' ? 'Bearer ' : '',
        secret: secret.trim(),
      })
      setName('')
      setBaseUrl('')
      setSecret('')
      setShowForm(false)
      setNotice('Your API connection was saved securely. Its secret will never appear in workflow settings.')
      await refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this API connection.')
    } finally {
      setBusy('')
    }
  }

  async function testConnection(connection: AutomationApiConnection) {
    setBusy('test:' + connection.id)
    setError('')
    setNotice('')
    try {
      const response = await automationConnectionRequest<{ result: { status: number; statusText: string } }>(app.backend, {
        action: 'request',
        connectionId: connection.id,
        method: 'GET',
        path: '/',
      })
      const status = response.result.status
      if (status === 401 || status === 403) {
        setError(connection.name + ' responded with HTTP ' + status + '. Check the saved key or its permissions.')
      } else {
        setNotice(connection.name + ' reached its API address (HTTP ' + status + '). You can now use it in a workflow.')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not test this connection.')
    } finally {
      setBusy('')
    }
  }

  async function disconnect(connection: AutomationApiConnection) {
    if (!window.confirm('Remove "' + connection.name + '" and permanently delete its saved API secret? Workflows using it will need another connection before they can run.')) return
    setBusy('delete:' + connection.id)
    setError('')
    setNotice('')
    try {
      await automationConnectionRequest(app.backend, { action: 'delete', connectionId: connection.id })
      setConnections(current => {
        const next = current.filter(item => item.id !== connection.id)
        onChange?.(next)
        return next
      })
      setNotice(connection.name + ' was disconnected and its encrypted secret was deleted.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not disconnect this API.')
    } finally {
      setBusy('')
    }
  }

  return <section className="wa-api-connections">
    <div className="wa-api-connections-head">
      <div>
        <p className="wa-eyebrow">APP CONNECTIONS</p>
        <h3>Connect the services you use.</h3>
        <p>Connect a service once, then select it in any workflow. Quorlyth keeps your API keys encrypted and never puts them on the workflow canvas.</p>
      </div>
      <button type="button" className="btn p" onClick={() => { setShowForm(value => !value); setError(''); setNotice('') }} disabled={!!busy}>
        {showForm ? 'Close' : 'Add API connection'}
      </button>
    </div>

    {error && <p className="wa-error" role="alert">{error}</p>}
    {notice && <p className="wa-api-notice" role="status">{notice}</p>}

    {connections.length ? <div className="wa-api-connection-list">
      {connections.map(connection => <article className="wa-api-connection" key={connection.id}>
        <span className="wa-api-connection-icon">API</span>
        <div className="wa-api-connection-copy">
          <strong>{connection.name}</strong>
          <small>{connection.base_url}</small>
          <span>{connection.auth_header_name} authentication · Encrypted</span>
        </div>
        <div className="wa-api-connection-actions">
          <button type="button" className="btn" disabled={!!busy} onClick={() => void testConnection(connection)}>{busy === 'test:' + connection.id ? 'Checking…' : 'Test'}</button>
          <button type="button" className="btn wa-api-disconnect" disabled={!!busy} onClick={() => void disconnect(connection)}>{busy === 'delete:' + connection.id ? 'Removing…' : 'Disconnect'}</button>
        </div>
      </article>)}
    </div> : <p className="wa-api-empty">{loading ? 'Loading your saved connections…' : 'No custom API connections yet. Add one for a service that Quorlyth does not connect to natively.'}</p>}

    {showForm && <form className="wa-api-connect-form" onSubmit={event => void saveConnection(event)}>
      <div>
        <strong>Add a service connection</strong>
        <p>Use this for an app that provides an API key or token. For services with a Quorlyth sign-in connection, use the dedicated Connect button in Connected social accounts.</p>
      </div>
      <label><span>What should we call this connection?</span><input value={name} onChange={event => setName(event.target.value)} maxLength={80} placeholder="e.g. WhatsApp Business, CRM, Helpdesk" required /></label>
      <label><span>API address</span><input type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://api.example.com" required /><small>Use the public HTTPS address supplied by the service.</small></label>
      <div className="wa-api-auth-row">
        <label><span>How does this service authenticate?</span><select value={authMode} onChange={event => chooseAuthMode(event.target.value as 'bearer' | 'api-key')}><option value="bearer">Bearer token</option><option value="api-key">API key in a header</option></select></label>
        {authMode === 'api-key' && <label><span>Header name</span><input value={headerName} onChange={event => setHeaderName(event.target.value)} maxLength={80} placeholder="X-API-Key" /></label>}
      </div>
      <label><span>{authMode === 'bearer' ? 'Access token' : 'API key'}</span><input type="password" autoComplete="new-password" value={secret} onChange={event => setSecret(event.target.value)} maxLength={10000} placeholder="Paste the key provided by the service" required /><small>This value is saved encrypted and is never shown again after you connect it.</small></label>
      <div className="wa-api-connect-footer"><button type="button" className="btn" disabled={!!busy} onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="btn p" disabled={!!busy}>{busy === 'save' ? 'Saving securely…' : 'Save connection'}</button></div>
    </form>}

    <div className="wa-api-native-note">
      <div><strong>Native social connections</strong><p>X, LinkedIn, Facebook Pages, Instagram and Pinterest use their own secure sign-in flow.</p></div>
      <button type="button" className="btn" onClick={() => window.location.assign('/settings?tab=social')}>Manage social accounts</button>
    </div>
  </section>
}
