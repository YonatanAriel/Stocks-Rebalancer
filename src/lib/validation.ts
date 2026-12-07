/** Input rules shared by server actions and API routes. Mirrors the database CHECK constraints. */

export const TICKER_RE = /^[A-Za-z0-9.^=-]{1,16}$/

export const isValidTicker = (value: unknown): value is string => typeof value === 'string' && TICKER_RE.test(value)

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export function assertTicker(value: unknown): string {
  if (!isValidTicker(value)) throw new Error('Invalid ticker.')
  return value
}

export function assertName(value: unknown, max = 200): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || value.length > max) throw new Error('Invalid name.')
  return value
}

export function assertNumber(value: unknown, label: string, min: number, max: number): number {
  if (!finite(value) || value < min || value > max) throw new Error(`Invalid ${label}.`)
  return value
}

/** Only same-site paths: blocks "https://evil.com", "//evil.com", "@evil.com" and backslash tricks. */
export function safeRedirectPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\') || /[\u0000-\u001f]/.test(next)) return fallback
  return next
}
