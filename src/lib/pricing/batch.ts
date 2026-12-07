import { createTtlCache } from './cache'
import { resolveLivePrice } from './quote'
import { NO_QUOTE, type PriceQuote } from './types'

const CONCURRENCY = 3
const CACHE_TTL_MS = 60_000
const cache = createTtlCache<PriceQuote>(CACHE_TTL_MS)

/** What to price: the ticker, plus the stored name when known (it lets foreign-issued TASE funds be matched). */
export interface PriceTarget {
  ticker: string
  name?: string | null
}

async function resolveOne({ ticker, name }: PriceTarget): Promise<PriceQuote> {
  const cached = cache.get(ticker)
  if (cached) return cached
  try {
    const quote = await resolveLivePrice(ticker, name)
    if (quote.price !== null) cache.set(ticker, quote)
    return quote
  } catch {
    return NO_QUOTE
  }
}

/** Resolves many tickers a few at a time. A ticker that fails maps to NO_QUOTE; this never throws. */
export async function resolvePrices(targets: PriceTarget[]): Promise<Map<string, PriceQuote>> {
  const unique = [...new Map(targets.map((t) => [t.ticker, t])).values()]
  const quotes = new Map<string, PriceQuote>()
  for (let i = 0; i < unique.length; i += CONCURRENCY) {
    const batch = unique.slice(i, i + CONCURRENCY)
    const results = await Promise.all(batch.map(resolveOne))
    batch.forEach(({ ticker }, index) => quotes.set(ticker, results[index]))
  }
  return quotes
}
