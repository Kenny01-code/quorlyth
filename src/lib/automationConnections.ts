import type { Backend } from '../backend'

export interface AutomationApiConnection {
  id: string
  name: string
  base_url: string
  auth_header_name: string
  auth_prefix: string
  status: 'connected' | 'needs_attention'
  created_at: string
  last_used_at?: string | null
  source?: 'api' | 'oauth'
  provider?: string
}

export interface AutomationApiResult {
  ok: boolean
  status: number
  statusText: string
  contentType: string
  output: unknown
  truncated?: boolean
  connectionName?: string
}

export async function automationConnectionRequest<T = Record<string, unknown>>(
  backend: Backend | null | undefined,
  body: Record<string, unknown>,
): Promise<T> {
  if (backend?.auth.mode !== 'supabase') {
    throw new Error('Sign in to a live Quorlyth account before connecting external APIs.')
  }
  const token = await backend.auth.accessToken?.()
  if (!token) throw new Error('Your Quorlyth session expired. Sign in again.')
  const url = String(import.meta.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
  const key = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '')
  if (!url || !key) throw new Error('Automation connections are missing their public Supabase settings.')
  const response = await fetch(url + '/functions/v1/automation-connections', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: key,
      Authorization: 'Bearer ' + token,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  const result = await response.json().catch(() => ({})) as Record<string, unknown>
  if (!response.ok || result.ok === false) {
    throw new Error(typeof result.error === 'string' ? result.error : 'The automation connection request did not complete.')
  }
  return result as T
}

export async function loadAutomationApiConnections(backend: Backend | null | undefined) {
  return automationConnectionRequest<{ ok: true; connections: AutomationApiConnection[] }>(backend, { action: 'list' })
}
