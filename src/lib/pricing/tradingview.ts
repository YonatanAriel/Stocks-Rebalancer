import { createTtlCache } from './cache'
import { israeliIsin } from './israeli-isin'
import { withTimeout } from './timeout'

const SCAN_URL = 'https://scanner.tradingview.com/israel/scan'
const TIMEOUT_MS = 6000
const COLUMNS = ['description', 'close', 'currency']
const cache = createTtlCache<TradingViewQuote>(60_000)

export interface TradingViewQuote {
  price: number | null
  name: string | null
}

type Row = { d?: [string, number, string] }
type Filter = { left: string; operation: string; right: string }

const VARIANT_WORDS = ['acc', 'accum', 'accumulating', 'dist', 'usd', 'eur']

const NONE: TradingViewQuote = { price: null, name: null }

/** TradingView quotes TASE funds in agorot ("ILA"); ILS values are returned as they are. */
export function parseScanRow(row: Row | undefined): TradingViewQuote {
  const [name, close, currency] = row?.d ?? []
  if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) return NONE
  return { price: currency === 'ILA' ? close / 100 : close, name: name ?? null }
}

/** Compares fund names ignoring case, punctuation and the accumulation/currency suffixes that vary by site. */
export function normalizeFundName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !VARIANT_WORDS.includes(word))
    .join(' ')
}

/** TradingView's text search can't cross punctuation ("S&P"), so search with the longest plain-text piece. */
export function searchTerm(name: string): string {
  const plain = name.toLowerCase().split(/\s+/).filter((word) => !VARIANT_WORDS.includes(word)).join(' ')
  const pieces = plain.split(/[^a-z0-9 ]/).map((p) => p.trim())
  return pieces.reduce((best, piece) => (piece.length > best.length ? piece : best), '')
}

/** The single row whose name equals the wanted one; ambiguity or no match means "don't guess". */
export function pickByName(rows: Row[], wantedName: string): Row | undefined {
  const wanted = normalizeFundName(wantedName)
  const matches = rows.filter((row) => row.d && normalizeFundName(row.d[0]) === wanted)
  return matches.length === 1 ? matches[0] : undefined
}

async function scan(filter: Filter, range = 20): Promise<Row[]> {
  const response = await withTimeout(
    fetch(SCAN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ filter: [filter], columns: COLUMNS, range: [0, range] }),
      cache: 'no-store',
    }),
    TIMEOUT_MS,
    'TradingView'
  )
  if (!response.ok) return []
  const body = (await response.json()) as { data?: Row[] }
  return Array.isArray(body.data) ? body.data : []
}

/**
 * Price of a TASE-listed security without any hand-kept mapping: Israeli-issued funds are found by the ISIN
 * derived from their number, foreign-issued ones (e.g. Irish UCITS ETFs) by their exact name.
 */
export async function fetchTradingViewQuote(securityId: string, name?: string | null): Promise<TradingViewQuote> {
  const key = `${securityId}|${name ?? ''}`
  const cached = cache.get(key)
  if (cached) return cached
  try {
    const isin = israeliIsin(securityId)
    const byIsin = isin ? await scan({ left: 'isin', operation: 'equal', right: isin }, 2) : []
    let row = byIsin.length === 1 ? byIsin[0] : undefined
    if (!row && name) row = pickByName(await scan({ left: 'description', operation: 'match', right: searchTerm(name) }, 50), name)
    const quote = parseScanRow(row)
    if (quote.price) cache.set(key, quote)
    return quote
  } catch {
    return NONE
  }
}
