import { FormEvent, useEffect, useState } from 'react'
import { useApp } from '../data/AppProvider'
import { automationConnectionRequest, loadAutomationApiConnections, type AutomationApiConnection } from '../lib/automationConnections'
import { loadSocialAccounts, socialAccountsRequest } from '../lib/socialAccounts'
import { AutomationProviderIcon } from './AutomationProviderIcon'

export function AutomationConnections({ onChange }: { onChange?: (connections: AutomationApiConnection[]) => void }) {
  const app = useApp()
  const [connections, setConnections] = useState<AutomationApiConnection[]>([])
  const [loading, setLoading] = useState(true)
  const [oauthConfigured, setOauthConfigured] = useState({ google: false, slack: false, github: false })
  const [showForm, setShowForm] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [name, setName] = useState('')
  const [baseUrl, setBaseUrl] = useState('')
  const [authMode, setAuthMode] = useState<'bearer' | 'api-key' | 'custom'>('bearer')
  const [serviceChoice, setServiceChoice] = useState('')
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
      const [result, accountSetup] = await Promise.all([
        loadAutomationApiConnections(app.backend),
        loadSocialAccounts(app.backend),
      ])
      const available = result.connections || []
      setConnections(available)
      setOauthConfigured({
        google: !!accountSetup.providerConfigured?.google,
        slack: !!accountSetup.providerConfigured?.slack,
        github: !!accountSetup.providerConfigured?.github,
      })
      onChange?.(available)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load your connected apps.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh() }, [app.backend, app.me?.id])

  function chooseService(value: string) {
    setServiceChoice(value)
    const presets: Record<string, { name: string; baseUrl: string; header: string; prefix: string; mode: 'bearer' | 'api-key' | 'custom' }> = {
      whatsapp: { name: 'WhatsApp Business', baseUrl: 'https://graph.facebook.com', header: 'Authorization', prefix: 'Bearer ', mode: 'bearer' },
      slack: { name: 'Slack', baseUrl: 'https://slack.com', header: 'Authorization', prefix: 'Bearer ', mode: 'bearer' },
      discord: { name: 'Discord Bot', baseUrl: 'https://discord.com/api/v10', header: 'Authorization', prefix: 'Bot ', mode: 'custom' },
      github: { name: 'GitHub', baseUrl: 'https://api.github.com', header: 'Authorization', prefix: 'Bearer ', mode: 'bearer' },
      hubspot: { name: 'HubSpot', baseUrl: 'https://api.hubapi.com', header: 'Authorization', prefix: 'Bearer ', mode: 'bearer' },
      airtable: { name: 'Airtable', baseUrl: 'https://api.airtable.com', header: 'Authorization', prefix: 'Bearer ', mode: 'bearer' },
      linear: { name: 'Linear', baseUrl: 'https://api.linear.app', header: 'Authorization', prefix: 'Bearer ', mode: 'bearer' },
    }
    if (value === 'custom') {
      setName('')
      setBaseUrl('')
      setAuthMode('bearer')
      setHeaderName('Authorization')
      setAuthPrefix('Bearer ')
      return
    }
    const preset = presets[value]
    if (!preset) return
    setName(preset.name)
    setBaseUrl(preset.baseUrl)
    setAuthMode(preset.mode)
    setHeaderName(preset.header)
    setAuthPrefix(preset.prefix)
  }

  function chooseAuthMode(value: 'bearer' | 'api-key' | 'custom') {
    setAuthMode(value)
    if (value === 'bearer') {
      setHeaderName('Authorization')
      setAuthPrefix('Bearer ')
    } else if (value === 'api-key') {
      setHeaderName('X-API-Key')
      setAuthPrefix('')
    } else {
      setHeaderName('Authorization')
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
        authPrefix: authPrefix,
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
      const host = new URL(connection.base_url).hostname.toLowerCase()
      const testPath = host === 'slack.com' ? '/api.test'
        : host === 'www.googleapis.com' ? '/oauth2/v3/userinfo'
          : host === 'discord.com' ? '/users/@me'
          : host === 'api.github.com' ? '/user'
            : host === 'api.linear.app' ? '/viewer'
              : host === 'api.airtable.com' ? '/v0/meta/whoami'
                : host === 'api.hubapi.com' ? '/crm/v3/objects/contacts?limit=1'
                  : '/'
      if (host === 'graph.facebook.com') {
        setNotice(connection.name + ' is saved securely. WhatsApp Business needs a phone number ID and an approved API operation to test; add those in your workflow action.')
        return
      }
      const response = await automationConnectionRequest<{ result: { status: number; statusText: string; output?: { ok?: boolean; error?: string } } }>(app.backend, {
        action: 'request',
        connectionId: connection.id,
        method: 'GET',
        path: testPath,
      })
      const status = response.result.status
      const output = response.result.output as Record<string, unknown> | undefined
      const apiMessage = typeof output?.message === 'string' ? output.message
        : typeof output?.error === 'string' ? output.error
          : Array.isArray(output?.errors) && typeof output.errors[0]?.message === 'string' ? String(output.errors[0].message)
            : ''
      const failed = status < 200 || status >= 300 || output?.ok === false
      if (host === 'api.hubapi.com' && status === 401) {
        setError('HubSpot rejected the saved Service Key (HTTP 401). Re-copy the full key from HubSpot using Show → Copy, then replace the saved connection. This is an authentication failure, not a missing CRM scope.')
      } else if (host === 'api.hubapi.com' && status === 403) {
        setError('HubSpot accepted the Service Key but denied the Contacts API request (HTTP 403). Check that crm.objects.contacts.read is selected on this key.' + (apiMessage ? ' ' + apiMessage.slice(0, 180) : ''))
      } else if (failed) {
        setError(connection.name + ' returned HTTP ' + status + (apiMessage ? ': ' + apiMessage.slice(0, 180) : '. Check the service response and saved permissions.'))
      } else {
        setNotice(connection.name + ' reached its API address (HTTP ' + status + '). You can now use it in a workflow.')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not test this connection.')
    } finally {
      setBusy('')
    }
  }

  async function connectOAuth(provider: 'google' | 'slack' | 'github') {
    setBusy('oauth:' + provider)
    setError('')
    setNotice('')
    try {
      if (!oauthConfigured[provider]) throw new Error('This app has not been configured by the Quorlyth platform owner yet. Open Settings → Connected app accounts to finish the one-time setup.')
      const result = await socialAccountsRequest<{ authUrl?: string }>(app.backend, { action: 'start', provider, returnTo: 'automations' })
      if (!result.authUrl || !/^https:\/\//i.test(result.authUrl)) throw new Error('The provider returned an invalid sign-in address.')
      window.location.assign(result.authUrl)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start account authorization.')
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

    <div className="wa-api-oauth-section">
      <div className="wa-api-oauth-heading">
        <strong>Connect with your account</strong>
        <p>Choose a service, sign in on its own website and approve the access. Quorlyth never asks for your provider password.</p>
      </div>
      <div className="wa-api-oauth-list">
        {([
          { id: 'google' as const, label: 'Google Workspace', detail: 'Gmail and Google Sheets access' },
          { id: 'slack' as const, label: 'Slack', detail: 'Send messages through a connected workspace' },
          { id: 'github' as const, label: 'GitHub', detail: 'Use repositories and account data in workflows' },
        ]).map(provider => {
          const saved = connections.filter(connection => connection.source === 'oauth' && connection.provider === provider.id)
          const connecting = busy === 'oauth:' + provider.id
          return <article className="wa-api-oauth-card" key={provider.id}>
            <div className="wa-api-provider-card-head"><span className="wa-api-provider-mark"><AutomationProviderIcon provider={provider.id} /></span><div className="wa-api-provider-card-copy"><strong>{provider.label}</strong><small>{provider.detail}</small>{saved.length > 0 && <small className="wa-api-oauth-account-count">{saved.length} account{saved.length === 1 ? '' : 's'} connected</small>}</div></div>
            <button type="button" className="btn p" disabled={!!busy || !oauthConfigured[provider.id]} title={!oauthConfigured[provider.id] ? 'The platform owner must configure this provider app once.' : 'Continue to the provider to approve access.'} onClick={() => void connectOAuth(provider.id)}>{connecting ? 'Opening…' : oauthConfigured[provider.id] ? saved.length ? 'Add another account' : 'Connect' : 'Setup needed'}</button>
          </article>
        })}
      </div>
      <p className="wa-api-oauth-foot">The platform owner configures each provider app once. After that, every user connects their own account with a normal provider sign-in and permission approval.</p>
      <button type="button" className="btn" onClick={() => window.location.assign('/settings?tab=social')}>Manage connected app setup</button>
    </div>

    {connections.length ? <div className="wa-api-connection-list">
      {connections.map(connection => <article className="wa-api-connection" key={connection.id}>
        <span className="wa-api-connection-icon"><AutomationProviderIcon provider={connection.provider} baseUrl={connection.base_url} name={connection.name} /></span>
        <div className="wa-api-connection-copy">
          <strong>{connection.name}</strong>
          <small>{connection.base_url}</small>
          <span>{connection.source === 'oauth' ? 'Authorised with ' + (connection.provider || 'the provider') + ' · Token encrypted' : connection.auth_header_name + ' authentication · Encrypted'}</span>
        </div>
        <div className="wa-api-connection-actions">
          <button type="button" className="btn" disabled={!!busy} onClick={() => void testConnection(connection)}>{busy === 'test:' + connection.id ? 'Checking…' : 'Test'}</button>
          <button type="button" className="btn wa-api-disconnect" disabled={!!busy} onClick={() => void disconnect(connection)}>{busy === 'delete:' + connection.id ? 'Removing…' : 'Disconnect'}</button>
        </div>
      </article>)}
    </div> : <p className="wa-api-empty">{loading ? 'Loading your saved connections…' : 'No custom API connections yet. Add one for a service that Quorlyth does not connect to natively.'}</p>}

    {showForm && <form className="wa-api-connect-form" onSubmit={event => void saveConnection(event)}>
      <div>
        <strong>Choose the service you want to connect</strong>
        <p>Quorlyth fills in the standard API address and sign-in format for common services. You only provide the key issued by that service.</p>
      </div>
      <label><span>Service</span><div className="wa-api-service-select"><AutomationProviderIcon provider={serviceChoice} baseUrl={baseUrl} name={name} /><select value={serviceChoice} onChange={event => chooseService(event.target.value)} required><option value="">Choose a service…</option><option value="whatsapp">WhatsApp Business (Meta Cloud API)</option><option value="slack">Slack</option><option value="discord">Discord bot</option><option value="github">GitHub</option><option value="hubspot">HubSpot</option><option value="airtable">Airtable</option><option value="linear">Linear</option><option value="custom">Another API service</option></select></div></label>
      <label><span>What should we call this connection?</span><input value={name} onChange={event => setName(event.target.value)} maxLength={80} placeholder="e.g. WhatsApp Business, CRM, Helpdesk" readOnly={!!serviceChoice && serviceChoice !== "custom"} required /></label>
      <label><span>API address</span><input type="url" value={baseUrl} onChange={event => setBaseUrl(event.target.value)} placeholder="https://api.example.com" readOnly={!!serviceChoice && serviceChoice !== "custom"} required /><small>Use the public HTTPS address supplied by the service.</small></label>
      <div className="wa-api-auth-row">
        <label><span>Authentication format</span><select value={authMode} onChange={event => chooseAuthMode(event.target.value as 'bearer' | 'api-key' | 'custom')}><option value="bearer">Bearer token</option><option value="api-key">API key header</option><option value="custom">Custom token header</option></select></label>
        {authMode !== 'bearer' && <label><span>Header name</span><input value={headerName} onChange={event => setHeaderName(event.target.value)} maxLength={80} placeholder="X-API-Key" />{authMode === 'custom' && <small>For example, Discord uses Authorization with the prefix Bot.</small>}</label>}
      </div>
      {authMode === 'custom' && <label><span>Token prefix</span><input value={authPrefix} onChange={event => setAuthPrefix(event.target.value)} maxLength={80} placeholder="Bot " /><small>Leave blank when the service does not use a prefix.</small></label>}
      <label><span>{authMode === 'bearer' ? 'Access token' : 'API key'}</span><input type="password" autoComplete="new-password" value={secret} onChange={event => setSecret(event.target.value)} maxLength={10000} placeholder="Paste the key provided by the service" required /><small>This value is saved encrypted and is never shown again after you connect it.</small></label>
      <div className="wa-api-connect-footer"><button type="button" className="btn" disabled={!!busy} onClick={() => setShowForm(false)}>Cancel</button><button type="submit" className="btn p" disabled={!!busy}>{busy === 'save' ? 'Saving securely…' : 'Save connection'}</button></div>
    </form>}

    <div className="wa-api-native-note">
      <div><strong>Other native account connections</strong><p>X, LinkedIn, Facebook Pages, Instagram and Pinterest are also supported through their provider sign-in flow. One-time app setup is managed by the Quorlyth platform owner.</p></div>
      <button type="button" className="btn" onClick={() => window.location.assign('/settings?tab=social')}>Manage app connections</button>
    </div>
  </section>
}
