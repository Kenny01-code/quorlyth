import { SocialBrandIcon, type SocialBrandName } from './SocialBrandIcon'
import { QuorlythGlyph } from './QuorlythGlyph'

const PROVIDERS = new Set<SocialBrandName>([
  'x','linkedin','facebook','instagram','pinterest','threads','bluesky','reddit',
  'whatsapp','telegram','tiktok','youtube','github','discord','slack','google',
  'hubspot','airtable','linear',
])

function knownProvider(value: string): SocialBrandName | null {
  const candidate = value.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  return PROVIDERS.has(candidate as SocialBrandName) ? candidate as SocialBrandName : null
}

export function resolveAutomationProvider(provider?: string | null, baseUrl?: string | null, name?: string | null): SocialBrandName | null {
  const explicit = knownProvider(provider || '')
  if (explicit) return explicit
  const source = [baseUrl, name, provider].filter(Boolean).join(' ').toLowerCase()
  if (/github|api\.github\.com/.test(source)) return 'github'
  if (/discord/.test(source)) return 'discord'
  if (/slack/.test(source)) return 'slack'
  if (/google|gmail|googleapis/.test(source)) return 'google'
  if (/hub ?spot|hubapi/.test(source)) return 'hubspot'
  if (/airtable/.test(source)) return 'airtable'
  if (/linear\.app|linear/.test(source)) return 'linear'
  if (/whatsapp|graph\.facebook/.test(source)) return 'whatsapp'
  if (/linkedin/.test(source)) return 'linkedin'
  if (/instagram/.test(source)) return 'instagram'
  if (/pinterest/.test(source)) return 'pinterest'
  if (/facebook|meta/.test(source)) return 'facebook'
  if (/threads/.test(source)) return 'threads'
  if (/bluesky/.test(source)) return 'bluesky'
  if (/reddit/.test(source)) return 'reddit'
  if (/telegram/.test(source)) return 'telegram'
  if (/tiktok/.test(source)) return 'tiktok'
  if (/youtube/.test(source)) return 'youtube'
  if (/\bx\b|twitter/.test(source)) return 'x'
  return null
}

export function AutomationProviderIcon({ provider, baseUrl, name, className = '' }: {
  provider?: string | null
  baseUrl?: string | null
  name?: string | null
  className?: string
}) {
  const brand = resolveAutomationProvider(provider, baseUrl, name)
  return (
    <span className={('automation-provider-icon' + (brand ? ' automation-provider-icon--' + brand : '') + ' ' + className).trim()} aria-hidden="true">
      {brand ? <SocialBrandIcon name={brand} /> : <QuorlythGlyph name="link" size={17} />}
    </span>
  )
}
