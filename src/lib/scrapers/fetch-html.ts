import { SCRAPER_PROVIDERS, type ScraperProvider } from './providers'

const TIMEOUT_MS = 12_000
const COOLDOWN_MS = 10 * 60_000
/** No quote page is anywhere near this; refuse anything bigger instead of buffering it. */
const MAX_HTML_CHARS = 5_000_000
/** Statuses that mean "out of credits / blocked / bad key": skip this provider for a while. */
const QUOTA_STATUSES = new Set([401, 402, 403, 429])
const BROWSER_HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'accept-language': 'he-IL,he;q=0.9,en;q=0.8',
}

const coolingUntil = new Map<string, number>()

const isChallengePage = (html: string) => /Just a moment\.\.\.|cf-browser-verification/.test(html)

async function viaProvider(provider: ScraperProvider, key: string, target: string): Promise<string | null> {
  try {
    const response = await fetch(provider.requestUrl(target, key), { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (QUOTA_STATUSES.has(response.status)) coolingUntil.set(provider.name, Date.now() + COOLDOWN_MS)
    if (!response.ok) return null
    const html = await response.text()
    return html.length > MAX_HTML_CHARS || isChallengePage(html) ? null : html
  } catch {
    return null
  }
}

async function direct(target: string): Promise<string | null> {
  try {
    const response = await fetch(target, { headers: BROWSER_HEADERS, cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!response.ok) return null
    const html = await response.text()
    return html.length > MAX_HTML_CHARS || isChallengePage(html) ? null : html
  } catch {
    return null
  }
}

/** Tries each configured scraping provider in order (skipping ones that recently ran out), then a plain request. */
export async function fetchHtml(target: string, env: Record<string, string | undefined> = process.env): Promise<string | null> {
  for (const provider of SCRAPER_PROVIDERS) {
    const key = env[provider.envVar]?.trim()
    if (!key || (coolingUntil.get(provider.name) ?? 0) > Date.now()) continue
    const html = await viaProvider(provider, key, target)
    if (html) return html
  }
  return direct(target)
}

export const resetScraperCooldowns = () => coolingUntil.clear()
