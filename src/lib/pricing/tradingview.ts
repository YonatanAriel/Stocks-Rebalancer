import { createTtlCache } from './cache'
import { TASE_TRADINGVIEW_SYMBOLS } from './tase-symbols'
import { withTimeout } from './timeout'

const SCAN_URL = 'https://scanner.tradingview.com/israel/scan'
const TIMEOUT_MS = 6000
const cache = createTtlCache<{ price: number; name: string | null }>(60_000)

export interface TradingViewQuote {
  price: number | null
  name: string | null
}

interface ScanResponse {
  data?: { d?: [string, number, string] }[]
}

/** TradingView quotes TASE funds in agorot ("ILA"); ILS values are returned as they are. */
export function parseScanRow(row: { d?: [string, number, string] } | undefined): TradingViewQuote {
  const [name, close, currency] = row?.d ?? []
  if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) return { price: null, name: null }
  return { price: currency === 'ILA' ? close / 100 : close, name: name ?? null }
}

export async function fetchTradingViewQuote(securityId: string): Promise<TradingViewQuote> {
  const symbol = TASE_TRADINGVIEW_SYMBOLS[securityId]
  if (!symbol) return { price: null, name: null }
  const cached = cache.get(symbol)
  if (cached) return cached
  try {
    const response = await withTimeout(
      fetch(SCAN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ symbols: { tickers: [symbol] }, columns: ['description', 'close', 'currency'] }),
        cache: 'no-store',
      }),
      TIMEOUT_MS,
      'TradingView'
    )
    if (!response.ok) return { price: null, name: null }
    const quote = parseScanRow(((await response.json()) as ScanResponse).data?.[0])
    if (quote.price) cache.set(symbol, { price: quote.price, name: quote.name })
    return quote
  } catch {
    return { price: null, name: null }
  }
}
