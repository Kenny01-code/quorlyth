import { DocStore } from './data/docstore'
import { createLocalStore } from './data/local'
import { createSupabaseStore } from './data/supabase'
import { Me } from './lib/types'
import { validateIdeaMediaFiles } from './lib/ideaMedia'

export interface RememberedAccount {
  id: string
  email: string
  name: string
  avatarUrl?: string
  lastUsedAt?: number
  current?: boolean
}
export interface Auth {
  mode: 'local' | 'supabase'
  accessToken?(): Promise<string | null>
  current(): Promise<Me | null>
  onChange(cb: (m: Me | null) => void): () => void
  signInGoogle(redirectTo?: string): Promise<void>
  signInLinkedIn(redirectTo?: string): Promise<void>
  signInEmail(email: string, password: string): Promise<void>
  signUpEmail(email: string, password: string, redirectTo?: string): Promise<{ sentLink?: boolean }>
  resetPassword(email: string): Promise<void>
  verifyRecoveryOtp(email: string, token: string): Promise<void>
  updatePassword(password: string): Promise<void>
  signOut(): Promise<void>
  listAccounts(): Promise<RememberedAccount[]>
  rememberCurrentAccount(): Promise<void>
  switchAccount(userId: string): Promise<void>
  forgetAccount(userId: string): Promise<void>
  deleteAccount(): Promise<void>
}
export interface PlatformAccessRequestRecord {
  id: string
  user_id: string | null
  full_name: string
  email: string
  message: string
  status: 'pending' | 'approved' | 'declined'
  created_at: string
}

export interface Backend {
  store: DocStore; auth: Auth
  isPlatformAdmin(): Promise<boolean>
  isPlatformOwner?(): Promise<boolean>
  reviewCommunityJoinRequest(cid: string, userId: string, status: 'approved' | 'declined'): Promise<void>
  submitPlatformAccessRequest?(input: { fullName: string; email: string; message: string }): Promise<void>
  listPlatformAccessRequests?(): Promise<PlatformAccessRequestRecord[]>
  reviewPlatformAccessRequest?(id: string, status: 'approved' | 'declined'): Promise<void>
  getPlatformAccessStatus?(): Promise<'pending' | 'approved' | 'declined' | null>
  uploadIdeaFile?(cid: string, ideaId: string, file: File): Promise<string>
  getIdeaFileUrl?(path: string): Promise<string>
  deleteIdeaFile?(path: string): Promise<void>
  uploadWorkFile?(ideaId: string, milestoneId: string, file: File): Promise<string>
  getWorkFileUrl?(path: string): Promise<string>
  deleteWorkFile?(path: string): Promise<void>
  uploadChatFile?(contextId: string, file: File): Promise<string>
  getChatFileUrl?(path: string): Promise<string>
  deleteChatFile?(path: string): Promise<void>
  reviewStandaloneEvidence?(input: {
    artifactId: string
    status: 'approved' | 'changes_requested'
    reviewNote: string
    reviewChecklist: Array<{ criterion: string; confirmed: boolean }>
  }): Promise<void>
  requestStandaloneManagerPromotion?(projectId: string, message?: string): Promise<void>
  reviewStandaloneManagerPromotion?(projectId: string, userId: string, status: 'approved' | 'declined'): Promise<void>
  requestStandaloneTaskAssignments?(taskId: string, assigneeIds: string[]): Promise<void>
  respondStandaloneTaskAssignment?(taskId: string, response: 'accepted' | 'declined'): Promise<void>
  respondStandaloneProjectInvitation?(projectId: string, response: 'accepted' | 'declined'): Promise<void>
  leaveStandaloneProject?(projectId: string): Promise<void>
  removeStandaloneProjectMember?(projectId: string, userId: string): Promise<void>
  appointStandaloneProjectManager?(projectId: string, userId: string): Promise<void>
  respondStandaloneManagerAppointment?(projectId: string, response: 'accepted' | 'declined'): Promise<void>
  requestCollaborationMilestoneAssignments?(milestoneId: string, assigneeIds: string[]): Promise<void>
  respondCollaborationMilestoneAssignment?(milestoneId: string, response: 'accepted' | 'declined'): Promise<void>
}

const ME_KEY = 'quorlyth:me'
const LOCAL_ACCOUNTS_KEY = 'quorlyth:accounts:v1'
const REMEMBERED_ACCOUNTS_KEY = 'quorlyth:account-sessions:v1'
const OWNER_CLAIM_MIGRATION = 'quorlyth:owner-claim-v1'

type RememberedSession = RememberedAccount & { accessToken: string; refreshToken: string }
function readRememberedSessions(): Record<string, RememberedSession> {
  try { return JSON.parse(localStorage.getItem(REMEMBERED_ACCOUNTS_KEY) || '{}') } catch { return {} }
}
function writeRememberedSessions(value: Record<string, RememberedSession>) {
  try { localStorage.setItem(REMEMBERED_ACCOUNTS_KEY, JSON.stringify(value)) }
  catch { throw new Error('This browser cannot save additional account sessions. Enable site storage and try again.') }
}

interface LocalAccount { id: string; email: string; name: string; salt: string; hash: string; createdAt?: number }

function localAccounts(): Record<string, LocalAccount> {
  try { return JSON.parse(localStorage.getItem(LOCAL_ACCOUNTS_KEY) || '{}') } catch { return {} }
}

function bytesToBase64(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))
}

async function passwordHash(password: string, salt: Uint8Array): Promise<string> {
  if (!crypto.subtle) throw new Error('Password auth requires a secure browser context.')
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const saltBuffer = new ArrayBuffer(salt.byteLength)
  new Uint8Array(saltBuffer).set(salt)
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: saltBuffer, iterations: 120000, hash: 'SHA-256' }, key, 256)
  return bytesToBase64(new Uint8Array(bits))
}

function localSession(account: Pick<LocalAccount, 'id' | 'email' | 'name' | 'createdAt'>): Me {
  return { id: account.id, email: account.email, name: account.name, ...(account.createdAt ? { createdAt: account.createdAt } : {}) }
}

function localAuth(): Auth {
  const subs = new Set<(m: Me | null) => void>()
  const get = (): Me | null => {
    try {
      const saved = JSON.parse(localStorage.getItem(ME_KEY) || 'null') as Me | null
      if (!saved) return null
      const account = saved.email ? localAccounts()[saved.email.toLowerCase()] : undefined
      return { ...saved, ...(saved.createdAt || !account?.createdAt ? {} : { createdAt: account.createdAt }) }
    } catch { return null }
  }
  const emit = () => subs.forEach(f => f(get()))
  return {
    mode: 'local',
    async accessToken() { return null },
    async current() { return get() },
    onChange(cb) { subs.add(cb); return () => { subs.delete(cb) } },
    async signInGoogle() { throw new Error('Google sign in needs Supabase. Add your keys to .env, see the README.') },
    async signInLinkedIn() { throw new Error('LinkedIn sign in needs a configured Supabase backend.') },
    async signInEmail(email, password) {
      const normalized = email.trim().toLowerCase()
      const account = localAccounts()[normalized]
      if (!account) throw new Error('No account found. Choose Create account to get started.')
      const salt = Uint8Array.from(atob(account.salt), c => c.charCodeAt(0))
      if (await passwordHash(password, salt) !== account.hash) throw new Error('Email or password is incorrect.')
      localStorage.setItem(ME_KEY, JSON.stringify(localSession(account)))
      emit()
    },
    async signUpEmail(email, password) {
      const normalized = email.trim().toLowerCase()
      const accounts = localAccounts()
      if (accounts[normalized]) throw new Error('An account with this email already exists. Sign in instead.')
      const salt = crypto.getRandomValues(new Uint8Array(16))
      const account: LocalAccount = {
        id: 'u_' + crypto.randomUUID(), email: normalized,
        name: normalized.split('@')[0], salt: bytesToBase64(salt), hash: await passwordHash(password, salt), createdAt: Date.now(),
      }
      accounts[normalized] = account
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
      localStorage.setItem(ME_KEY, JSON.stringify(localSession(account)))
      emit()
      return {}
    },
    async resetPassword() { throw new Error('Password reset email needs Supabase. Configure real auth in .env.') },
    async verifyRecoveryOtp() { throw new Error('Email OTP recovery requires a configured Supabase backend.') },
    async updatePassword(password) {
      const me = get()
      if (!me?.email) throw new Error('Sign in again before changing your password.')
      const accounts = localAccounts()
      const account = accounts[me.email.toLowerCase()]
      if (!account) throw new Error('Local account not found.')
      const salt = crypto.getRandomValues(new Uint8Array(16))
      account.salt = bytesToBase64(salt)
      account.hash = await passwordHash(password, salt)
      accounts[me.email.toLowerCase()] = account
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
    },
    async signOut() { localStorage.removeItem(ME_KEY); emit() },
    async listAccounts() {
      const current = get()
      return Object.values(localAccounts()).map(account => ({
        id: account.id, email: account.email, name: account.name,
        lastUsedAt: current?.id === account.id ? Date.now() : account.createdAt,
        current: current?.id === account.id,
      })).sort((first, second) => Number(!!second.current) - Number(!!first.current))
    },
    async rememberCurrentAccount() { if (!get()) throw new Error('Sign in before saving this account on the device.') },
    async switchAccount(userId) {
      const account = Object.values(localAccounts()).find(item => item.id === userId)
      if (!account) throw new Error('That account is no longer saved on this device.')
      localStorage.setItem(ME_KEY, JSON.stringify(localSession(account)))
      emit()
    },
    async forgetAccount(userId) {
      const current = get()
      if (current?.id === userId) throw new Error('Sign out of this account before removing it from this device.')
      const accounts = localAccounts()
      const entry = Object.entries(accounts).find(([, account]) => account.id === userId)
      if (!entry) return
      delete accounts[entry[0]]
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
    },
    async deleteAccount() {
      const current = get()
      if (!current?.email) throw new Error('Sign in again before deleting your account.')
      const accounts = localAccounts()
      delete accounts[current.email.toLowerCase()]
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts))
      localStorage.removeItem(ME_KEY)
      const store = createLocalStore()
      for (const path of ['profiles/' + current.id, 'members/' + current.id, 'votes/' + current.id, 'requests/' + current.id, 'data/users/' + current.id]) {
        try { await store.delete(path) } catch { /* Local account removal must not be blocked by optional profile records. */ }
      }
      emit()
    },
  }
}

export async function createBackend(): Promise<Backend> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (url || key) {
    if (!url || !key) {
      throw new Error('Supabase is partially configured. Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
    }

    const { store, sb } = await createSupabaseStore(url, key)
      const toMe = (u: any): Me | null => {
        if (!u) return null
        const google = u.identities?.find((identity: any) => identity.provider === 'google')?.identity_data || {}
        const metadata = u.user_metadata || {}
        return {
          id: u.id,
          email: u.email,
          name: metadata.full_name || metadata.name || google.full_name || google.name || (u.email || '').split('@')[0],
          avatarUrl: metadata.avatar_url || metadata.picture || google.avatar_url || google.picture || google.photo_url,
          ...(Number.isFinite(Date.parse(String(u.created_at || ''))) ? { createdAt: Date.parse(String(u.created_at)) } : {}),
        }
      }
      const auth: Auth = {
        mode: 'supabase',
        async accessToken() { const { data } = await sb.auth.getSession(); return data.session?.access_token || null },
        async current() {
          // Avoid blocking the first authenticated render on an Auth /user network roundtrip.
          // getClaims verifies the signed JWT; this project uses ES256 so the SDK can verify
          // locally with its cached JWKS. The session user is used only for created_at, a
          // first-time UI hint - never for identity or authorization.
          const { data: sessionData, error: sessionError } = await sb.auth.getSession()
          if (sessionError) throw sessionError
          const session = sessionData.session
          if (!session) return null

          const { data, error } = await sb.auth.getClaims()
          if (error) {
            // Preserve compatibility if the signing-key/JWKS verification path is temporarily unavailable.
            const { data: userData, error: userError } = await sb.auth.getUser()
            if (userError) throw userError
            return toMe(userData.user)
          }

          const claims = data?.claims
          if (!claims?.sub) return null
          return toMe({
            id: claims.sub,
            email: claims.email,
            user_metadata: claims.user_metadata || {},
            created_at: session.user?.created_at,
          })
        },
        onChange(cb) { const { data } = sb.auth.onAuthStateChange((_e, session) => { if (session) persistAccountSession(session); cb(toMe(session?.user)) }); return () => data.subscription.unsubscribe() },
        async signInGoogle(redirectTo) { const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirectTo || window.location.origin } }); if (error) throw error },
        async signInLinkedIn(redirectTo) { const { error } = await sb.auth.signInWithOAuth({ provider: 'linkedin_oidc', options: { redirectTo: redirectTo || window.location.origin } }); if (error) throw error },
        async signInEmail(email, password) { const { error } = await sb.auth.signInWithPassword({ email, password }); if (error) throw error },
        async signUpEmail(email, password, redirectTo) {
          const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo || window.location.origin } })
          if (error) throw error
          return { sentLink: !data.session }
        },
        async resetPassword(email) {
          const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/signin?recovery=1' })
          if (error) throw error
        },
        async verifyRecoveryOtp(email, token) {
          const { error } = await sb.auth.verifyOtp({ email: email.trim(), token: token.trim(), type: 'recovery' })
          if (error) throw error
        },
        async updatePassword(password) { const { error } = await sb.auth.updateUser({ password }); if (error) throw error },
        async signOut() { const { error } = await sb.auth.signOut({ scope: 'local' }); if (error) throw error },
        async listAccounts() {
          const { data, error } = await sb.auth.getSession()
          if (error) throw error
          if (data.session) persistAccountSession(data.session)
          const currentId = data.session?.user?.id
          return Object.values(readRememberedSessions())
            .map(({ accessToken: _accessToken, refreshToken: _refreshToken, ...account }) => ({ ...account, current: account.id === currentId }))
            .sort((first, second) => Number(!!second.current) - Number(!!first.current) || (second.lastUsedAt || 0) - (first.lastUsedAt || 0))
        },
        async rememberCurrentAccount() {
          const { data, error } = await sb.auth.getSession()
          if (error) throw error
          if (!data.session) throw new Error('Sign in before saving this account on the device.')
          persistAccountSession(data.session)
        },
        async switchAccount(userId) {
          const saved = readRememberedSessions()[userId]
          if (!saved?.refreshToken) throw new Error('That account is not saved on this device. Sign in again to add it.')
          const { data, error } = await sb.auth.setSession({ access_token: saved.accessToken, refresh_token: saved.refreshToken })
          if (error || !data.session) {
            const sessions = readRememberedSessions()
            delete sessions[userId]
            writeRememberedSessions(sessions)
            throw new Error(error?.message || 'This saved session expired. Sign in again to add the account.')
          }
          persistAccountSession(data.session)
        },
        async forgetAccount(userId) {
          const { data } = await sb.auth.getSession()
          if (data.session?.user?.id === userId) throw new Error('You cannot remove the active account session. Switch to another account first.')
          const sessions = readRememberedSessions()
          delete sessions[userId]
          writeRememberedSessions(sessions)
        },
        async deleteAccount() {
          const { data, error } = await sb.auth.getSession()
          if (error) throw error
          const session = data.session
          if (!session) throw new Error('Sign in again before deleting your account.')
          const response = await fetch(url + '/functions/v1/delete-account', {
            method: 'POST',
            headers: { apikey: key, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
            body: JSON.stringify({}),
          })
          const result = await response.json().catch(() => ({}))
          if (!response.ok) throw new Error(result.error || 'Account deletion could not be completed. Please try again.')
          const sessions = readRememberedSessions()
          delete sessions[session.user.id]
          writeRememberedSessions(sessions)
          await sb.auth.signOut({ scope: 'local' }).catch(() => undefined)
        },
      }
      function persistAccountSession(session: any) {
        const user = session?.user
        if (!user?.id || !session?.access_token || !session?.refresh_token) return
        const metadata = user.user_metadata || {}
        const name = metadata.full_name || metadata.name || (user.email || '').split('@')[0] || 'Quorlyth member'
        const sessions = readRememberedSessions()
        sessions[user.id] = {
          id: user.id,
          email: user.email || '',
          name,
          ...(metadata.avatar_url || metadata.picture ? { avatarUrl: metadata.avatar_url || metadata.picture } : {}),
          accessToken: session.access_token,
          refreshToken: session.refresh_token,
          lastUsedAt: Date.now(),
          current: true,
        }
        writeRememberedSessions(sessions)
      }
    return {
      store, auth,
      async reviewStandaloneEvidence(input) {
        const { error } = await sb.rpc('review_standalone_evidence', {
          p_artifact_id: input.artifactId,
          p_status: input.status,
          p_review_note: input.reviewNote,
          p_review_checklist: input.reviewChecklist,
        })
        if (error) throw new Error(error.message || 'Could not save the evidence review.')
      },
      async requestStandaloneManagerPromotion(projectId, message = '') {
        const { error } = await sb.rpc('request_standalone_manager_promotion', {
          p_project_id: projectId,
          p_message: message,
        })
        if (error) throw new Error(error.message || 'Could not submit the manager application.')
      },
      async reviewStandaloneManagerPromotion(projectId, userId, status) {
        const { error } = await sb.rpc('review_standalone_manager_promotion', {
          p_project_id: projectId,
          p_user_id: userId,
          p_status: status,
        })
        if (error) throw new Error(error.message || 'Could not save the manager application decision.')
      },
      async requestStandaloneTaskAssignments(taskId, assigneeIds) {
        const { error } = await sb.rpc('request_standalone_task_assignments', { p_task_id: taskId, p_assignee_ids: assigneeIds })
        if (error) throw new Error(error.message || 'Could not send task assignments.')
      },
      async respondStandaloneTaskAssignment(taskId, response) {
        const { error } = await sb.rpc('respond_standalone_task_assignment', { p_task_id: taskId, p_response: response })
        if (error) throw new Error(error.message || 'Could not save your task assignment response.')
      },
      async respondStandaloneProjectInvitation(projectId, response) {
        const { error } = await sb.rpc('respond_standalone_project_invitation', { p_project_id: projectId, p_response: response })
        if (error) throw new Error(error.message || 'Could not save your invitation response.')
      },
      async leaveStandaloneProject(projectId) {
        const { error } = await sb.rpc('leave_standalone_project', { p_project_id: projectId })
        if (error) throw new Error(error.message || 'Could not leave this project.')
      },
      async removeStandaloneProjectMember(projectId, userId) {
        const { error } = await sb.rpc('remove_standalone_project_member', { p_project_id: projectId, p_user_id: userId })
        if (error) throw new Error(error.message || 'Could not remove this teammate.')
      },
      async appointStandaloneProjectManager(projectId, userId) {
        const { error } = await sb.rpc('appoint_standalone_project_manager', { p_project_id: projectId, p_user_id: userId })
        if (error) throw new Error(error.message || 'Could not appoint this project manager.')
      },
      async respondStandaloneManagerAppointment(projectId, response) {
        const { error } = await sb.rpc('respond_standalone_manager_appointment', { p_project_id: projectId, p_response: response })
        if (error) throw new Error(error.message || 'Could not save your manager invitation response.')
      },
      async requestCollaborationMilestoneAssignments(milestoneId, assigneeIds) {
        const { error } = await sb.rpc('request_collaboration_milestone_assignments', { p_milestone_id: milestoneId, p_assignee_ids: assigneeIds })
        if (error) throw new Error(error.message || 'Could not send milestone assignments.')
      },
      async respondCollaborationMilestoneAssignment(milestoneId, response) {
        const { error } = await sb.rpc('respond_collaboration_milestone_assignment', { p_milestone_id: milestoneId, p_response: response })
        if (error) throw new Error(error.message || 'Could not save your milestone assignment response.')
      },
      async uploadIdeaFile(cid, ideaId, file) {
        const { data: userData, error: userError } = await sb.auth.getUser()
        if (userError || !userData.user) throw new Error('Sign in again before uploading idea media.')
        const mediaError = validateIdeaMediaFiles([file])
        if (mediaError) throw new Error(mediaError)
        const safeId = (value: string) => /^[a-zA-Z0-9_-]{1,160}$/.test(value)
        if (!safeId(cid) || !safeId(ideaId)) throw new Error('This community or idea ID is invalid.')
        const path = [cid, userData.user.id, ideaId, crypto.randomUUID()].join('/')
        const { error } = await sb.storage.from('quorlyth-idea-media').upload(path, file, {
          cacheControl: '3600',
          contentType: file.type,
          upsert: false,
        })
        if (error) throw new Error(error.message || 'Could not upload this idea attachment.')
        return path
      },
      async getIdeaFileUrl(path) {
        if (path.startsWith('local-idea/')) throw new Error('This file belongs to local mode.')
        const { data, error } = await sb.storage.from('quorlyth-idea-media').createSignedUrl(path, 3600)
        if (error || !data?.signedUrl) throw new Error(error?.message || 'Could not open this idea attachment.')
        return data.signedUrl
      },
      async deleteIdeaFile(path) {
        if (path.startsWith('local-idea/')) throw new Error('This file belongs to local mode.')
        const { error } = await sb.storage.from('quorlyth-idea-media').remove([path])
        if (error) throw new Error(error.message || 'Could not remove this idea attachment.')
      },
      async uploadWorkFile(ideaId, milestoneId, file) {
        const { data: userData, error: userError } = await sb.auth.getUser()
        if (userError || !userData.user) throw new Error('Sign in again before uploading project work.')
        if (file.size > 25 * 1024 * 1024) throw new Error('Each attachment must be 25 MB or smaller.')
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90) || 'attachment'
        const path = [ideaId, milestoneId, userData.user.id, crypto.randomUUID() + '-' + safeName].join('/')
        const { error } = await sb.storage.from('quorlyth-work-submissions').upload(path, file, {
          cacheControl: '3600',
          contentType: file.type || 'application/octet-stream',
          upsert: false,
        })
        if (error) throw new Error(error.message || 'Could not upload this attachment.')
        return path
      },
      async getWorkFileUrl(path) {
        if (path.startsWith('local/')) throw new Error('This file belongs to local mode.')
        const { data, error } = await sb.storage.from('quorlyth-work-submissions').createSignedUrl(path, 900)
        if (error || !data?.signedUrl) throw new Error(error?.message || 'Could not open this attachment.')
        return data.signedUrl
      },
      async deleteWorkFile(path) {
        if (path.startsWith('local/')) throw new Error('This file belongs to local mode.')
        const { error } = await sb.storage.from('quorlyth-work-submissions').remove([path])
        if (error) throw new Error(error.message || 'Could not remove this attachment.')
      },
      async uploadChatFile(contextId, file) {
        const { data: userData, error: userError } = await sb.auth.getUser()
        if (userError || !userData.user) throw new Error('Sign in again before sending chat attachments.')
        if (file.size > 25 * 1024 * 1024) throw new Error('Each chat attachment must be 25 MB or smaller.')
        const safeContext = contextId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 160)
        if (!safeContext || safeContext !== contextId) throw new Error('This conversation or workspace ID is invalid.')
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90) || 'attachment'
        const path = [safeContext, userData.user.id, crypto.randomUUID() + '-' + safeName].join('/')
        const { error } = await sb.storage.from('quorlyth-chat-attachments').upload(path, file, {
          cacheControl: '3600',
          contentType: file.type || 'application/octet-stream',
          upsert: false,
        })
        if (error) throw new Error(error.message || 'Could not upload this attachment.')
        return path
      },
      async getChatFileUrl(path) {
        if (path.startsWith('local-chat/')) throw new Error('This file belongs to local mode.')
        const { data, error } = await sb.storage.from('quorlyth-chat-attachments').createSignedUrl(path, 900)
        if (error || !data?.signedUrl) throw new Error(error?.message || 'Could not open this chat attachment.')
        return data.signedUrl
      },
      async deleteChatFile(path) {
        if (path.startsWith('local-chat/')) throw new Error('This file belongs to local mode.')
        const { error } = await sb.storage.from('quorlyth-chat-attachments').remove([path])
        if (error) throw new Error(error.message || 'Could not remove this chat attachment.')
      },
      async isPlatformAdmin() {
        const { data, error } = await sb.rpc('current_user_is_platform_admin')
        if (error) throw error
        return data === true
      },
      async isPlatformOwner() {
        const { data, error } = await sb.rpc('current_user_is_platform_owner')
        if (error) throw error
        return data === true
      },
      async submitPlatformAccessRequest(input) {
        const fullName = input.fullName.trim()
        const email = input.email.trim().toLowerCase()
        const message = input.message.trim()
        if (!fullName || fullName.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320 || !message || message.length > 1000) {
          throw new Error('Check your name, email address, and request message.')
        }
        const { data: sessionData, error: sessionError } = await sb.auth.getSession()
        if (sessionError) throw sessionError
        const { error } = await sb.from('access_requests').insert({
          user_id: sessionData.session?.user?.id ?? null,
          full_name: fullName,
          email,
          message,
          status: 'pending',
        })
        if (error) throw new Error(error.message || 'Could not submit your platform access request.')
      },
      async listPlatformAccessRequests() {
        const { data, error } = await sb.from('access_requests')
          .select('id,user_id,full_name,email,message,status,created_at')
          .order('created_at', { ascending: false })
        if (error) throw new Error(error.message || 'Could not load visitor platform access requests.')
        return (data || []) as PlatformAccessRequestRecord[]
      },
      async reviewPlatformAccessRequest(id, status) {
        const { error } = await sb.rpc('review_quorlyth_access_request', { request_id: id, next_status: status })
        if (error) throw new Error(error.message || 'Could not review this visitor access request.')
      },
      async getPlatformAccessStatus() {
        const { data: userData, error: userError } = await sb.auth.getUser()
        if (userError) throw userError
        const email = userData.user?.email?.trim().toLowerCase()
        if (!email) return null
        const { data, error } = await sb.from('workspace_members').select('status').eq('email', email).maybeSingle()
        if (error) throw new Error(error.message || 'Could not check your platform access status.')
        return data?.status === 'pending' || data?.status === 'approved' || data?.status === 'declined' ? data.status : null
      },
      async reviewCommunityJoinRequest(cid, userId, status) {
        const { error } = await sb.rpc('review_community_join_request', { p_cid: cid, p_user_id: userId, p_status: status })
        if (error) throw error
      },
    }
  }

  // Local storage is used only when neither Supabase credential is configured.
  const store = createLocalStore()
  // Older local builds silently made the first signed-in user the owner.
  // Preserve the space data, but require an explicit claim under the new flow.
  if (!localStorage.getItem(OWNER_CLAIM_MIGRATION)) {
    await store.delete('config/owner')
    localStorage.setItem(OWNER_CLAIM_MIGRATION, '1')
  }
  const auth = localAuth()
  return {
    store, auth,
    async isPlatformAdmin() { return false },
    async isPlatformOwner() {
      const current = await auth.current()
      const claim = await store.get('config/owner')
      return !!current && claim?.id === current.id
    },
    async submitPlatformAccessRequest() {
      throw new Error('Public access requests need the connected Quorlyth service. Please use the live platform and try again.')
    },
    async listPlatformAccessRequests() {
      const records = await store.exportAll()
      const rows = records
        .filter(record => record.path.startsWith('platformAccessRequests/') && !record.path.slice('platformAccessRequests/'.length).includes('/'))
        .map(record => ({ ...record.data, id: record.data?.id || record.path.slice('platformAccessRequests/'.length) })) as PlatformAccessRequestRecord[]
      return rows.sort((left, right) => right.created_at.localeCompare(left.created_at))
    },
    async reviewPlatformAccessRequest(id, status) {
      const path = 'platformAccessRequests/' + id
      const request = await store.get(path)
      if (!request || request.status !== 'pending') throw new Error('This visitor request is no longer pending.')
      await store.set(path, { ...request, status, reviewed_at: new Date().toISOString() })
      if (request.user_id) {
        await store.set('decisions/' + request.user_id, { status, at: Date.now() })
      }
    },
    async getPlatformAccessStatus() {
      const current = await auth.current()
      const currentEmail = current?.email?.trim().toLowerCase()
      if (!currentEmail) return null
      const records = await store.exportAll()
      const request = records.find(record =>
        record.path.startsWith('platformAccessRequests/')
        && record.data?.email?.toLowerCase() === currentEmail
      )?.data
      return request?.status === 'pending' || request?.status === 'approved' || request?.status === 'declined'
        ? request.status
        : null
    },
    async reviewCommunityJoinRequest(cid, userId, status) {
      const path = 'communityJoinRequests/' + cid + '__' + userId
      const request = await store.get(path)
      if (!request || request.status !== 'pending') throw new Error('This join request is no longer pending.')
      await store.set(path, { ...request, status, reviewedAt: Date.now() })
      if (status === 'approved') {
        const memberPath = 'members/' + userId
        const current = await store.get(memberPath) || {}
        await store.set(memberPath, { ...current, c: { ...(current.c || {}), [cid]: true } })
      }
    },
    async uploadIdeaFile(cid, ideaId, file) {
      const current = await auth.current()
      if (!current) throw new Error('Sign in before attaching media to an idea.')
      const mediaError = validateIdeaMediaFiles([file])
      if (mediaError) throw new Error(mediaError)
      if (file.size > 256 * 1024) throw new Error('Local mode supports files up to 256 KB. Configure Supabase Storage for larger idea media.')
      const safeId = (value: string) => /^[a-zA-Z0-9_-]{1,160}$/.test(value)
      if (!safeId(cid) || !safeId(ideaId)) throw new Error('This community or idea ID is invalid.')
      const path = 'local-idea/' + [cid, ideaId, current.id, crypto.randomUUID()].join('/')
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read this idea attachment.'))
        reader.onerror = () => reject(new Error('Could not read this idea attachment.'))
        reader.readAsDataURL(file)
      })
      await store.set('workFileBlobs/' + encodeURIComponent(path), { dataUrl, uploadedBy: current.id, at: Date.now() })
      return path
    },
    async getIdeaFileUrl(path) {
      if (!path.startsWith('local-idea/')) throw new Error('This file belongs to a configured storage backend.')
      const stored = await store.get('workFileBlobs/' + encodeURIComponent(path))
      if (typeof stored?.dataUrl !== 'string') throw new Error('This idea attachment is no longer available.')
      return stored.dataUrl
    },
    async deleteIdeaFile(path) {
      if (!path.startsWith('local-idea/')) throw new Error('This file belongs to a configured storage backend.')
      await store.delete('workFileBlobs/' + encodeURIComponent(path))
    },
    async uploadWorkFile(ideaId, milestoneId, file) {
      const current = await auth.current()
      if (!current) throw new Error('Sign in before attaching files to a submission.')
      if (file.size > 256 * 1024) throw new Error('Local mode supports files up to 256 KB. Configure Supabase Storage for larger project files.')
      const filename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90) || 'attachment'
      const path = 'local/' + ideaId + '/' + milestoneId + '/' + current.id + '/' + crypto.randomUUID() + '-' + filename
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read this file.'))
        reader.onerror = () => reject(new Error('Could not read this file.'))
        reader.readAsDataURL(file)
      })
      await store.set('workFileBlobs/' + encodeURIComponent(path), { dataUrl, uploadedBy: current.id, at: Date.now() })
      return path
    },
    async getWorkFileUrl(path) {
      if (!path.startsWith('local/')) throw new Error('This file belongs to a configured storage backend.')
      const stored = await store.get('workFileBlobs/' + encodeURIComponent(path))
      if (typeof stored?.dataUrl !== 'string') throw new Error('This attachment is no longer available.')
      return stored.dataUrl
    },
    async deleteWorkFile(path) {
      if (!path.startsWith('local/')) throw new Error('This file belongs to a configured storage backend.')
      await store.delete('workFileBlobs/' + encodeURIComponent(path))
    },
    async uploadChatFile(contextId, file) {
      const current = await auth.current()
      if (!current) throw new Error('Sign in before attaching a file to a message.')
      if (file.size > 256 * 1024) throw new Error('Local mode supports files up to 256 KB. Configure Supabase Storage for larger uploads.')
      const safeContext = contextId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 160)
      if (!safeContext || safeContext !== contextId) throw new Error('This conversation or workspace ID is invalid.')
      const filename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90) || 'attachment'
      const path = 'local-chat/' + safeContext + '/' + current.id + '/' + crypto.randomUUID() + '-' + filename
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read this file.'))
        reader.onerror = () => reject(new Error('Could not read this file.'))
        reader.readAsDataURL(file)
      })
      await store.set('workFileBlobs/' + encodeURIComponent(path), { dataUrl, uploadedBy: current.id, at: Date.now() })
      return path
    },
    async getChatFileUrl(path) {
      if (!path.startsWith('local-chat/')) throw new Error('This file belongs to a configured storage backend.')
      const stored = await store.get('workFileBlobs/' + encodeURIComponent(path))
      if (typeof stored?.dataUrl !== 'string') throw new Error('This chat attachment is no longer available.')
      return stored.dataUrl
    },
    async deleteChatFile(path) {
      if (!path.startsWith('local-chat/')) throw new Error('This file belongs to a configured storage backend.')
      await store.delete('workFileBlobs/' + encodeURIComponent(path))
    },
  }
}
