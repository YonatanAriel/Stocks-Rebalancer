import { fetchBizportalQuote } from './bizportal'
import { getUsdIlsRate, yahoo } from './fx'
import { fetchTradingViewQuote } from './tradingview'
import { fetchGoogleQuote } from './google-finance'
import { NO_QUOTE, type PriceQuote } from './types'

const isIsraeliSecurityId = (ticker: string) => /^\d{6,8}$/.test(ticker)

async function toIls(price: number, currency: string | null): Promise<number> {
  if (currency === 'USD') return price * (await getUsdIlsRate()).rate
  if (currency === 'ILA') return price / 100
  return price
}

async function fromGoogle(ticker: string): Promise<PriceQuote | null> {
  const quote = await fetchGoogleQuote(ticker)
  if (!quote.price) return null
  return { price: await toIls(quote.price, quote.currency || 'USD'), name: quote.name, source: 'google' }
}

async function yahooQuoteFor(ticker: string) {
  try {
    return await yahoo.quote(ticker)
  } catch {
    const match = (await yahoo.search(ticker)).quotes?.[0]?.symbol
    return typeof match === 'string' ? yahoo.quote(match) : undefined
  }
}

async function fromYahoo(ticker: string): Promise<PriceQuote | null> {
  const quote = await yahooQuoteFor(ticker)
  if (!quote?.regularMarketPrice) return null
  // Only USD is converted; other currencies are returned as quoted.
  const currency = (quote.currency || 'USD').toUpperCase()
  return {
    price: await toIls(quote.regularMarketPrice, currency),
    name: quote.longName || quote.shortName || null,
    source: 'yahoo',
  }
}

/** Looks a price up on the web (TradingView -> Bizportal -> Google Finance -> Yahoo), always returned in ILS. */
export async function resolveLivePrice(ticker: string, name?: string | null): Promise<PriceQuote> {
  if (isIsraeliSecurityId(ticker)) {
    // Free and reachable from the server, so it goes first and saves the paid scraper's credits.
    const tv = await fetchTradingViewQuote(ticker, name)
    if (tv.price) return { price: tv.price, name: tv.name, source: 'tradingview' }
    const biz = await fetchBizportalQuote(ticker)
    if (biz.price) return { price: biz.price, name: biz.name, source: 'bizportal' }
  }
  return (await fromGoogle(ticker)) ?? (await fromYahoo(ticker)) ?? NO_QUOTE
}
