export type BotGreetingKind = 'first' | 'returning' | 'long-break' | 'quiet'

export interface BotGreetingInput {
  firstTime: boolean
  lastOpenedAt?: number
  now?: number
}

export interface BotGreeting {
  kind: BotGreetingKind
  text: string
}

const QUIET_WINDOW_MS = 6 * 60 * 60 * 1000
const LONG_BREAK_MS = 7 * 24 * 60 * 60 * 1000

/** Keep the welcome short and neutral. It never uses account names or local time. */
export function createBotGreeting({ firstTime, lastOpenedAt = 0, now = Date.now() }: BotGreetingInput): BotGreeting {
  const elapsed = lastOpenedAt > 0 ? Math.max(0, now - lastOpenedAt) : Number.POSITIVE_INFINITY

  if (!firstTime && lastOpenedAt > 0 && elapsed < QUIET_WINDOW_MS) {
    return { kind: 'quiet', text: '' }
  }

  if (firstTime) return { kind: 'first', text: 'Hello.' }

  return {
    kind: lastOpenedAt > 0 && elapsed >= LONG_BREAK_MS ? 'long-break' : 'returning',
    text: 'Hello.',
  }
}
