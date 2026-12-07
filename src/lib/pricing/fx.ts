import YahooFinance from 'yahoo-finance2'
import { createTtlCache } from './cache'

export const yahoo = new YahooFinance()

const FALLBACK_USD_ILS = 3.7
const rateCache = createTtlCache<number>(60_000)

/** Current USD→ILS rate. `live: false` means the fixed fallback was used. */
export async function getUsdIlsRate(): Promise<{ rate: number; live: boolean }> {
  const cached = rateCache.get('usd-ils')
  if (cached) return { rate: cached, live: true }
  try {
    const quote = await yahoo.quote('ILS=X')
    if (quote.regularMarketPrice) {
      rateCache.set('usd-ils', quote.regularMarketPrice)
      return { rate: quote.regularMarketPrice, live: true }
    }
  } catch {
    // fall through to the fallback rate
  }
  return { rate: FALLBACK_USD_ILS, live: false }
}
