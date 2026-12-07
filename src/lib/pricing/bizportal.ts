import { scrapeBizportalEtf } from '../scrapeBizportalEtf'
import { createTtlCache } from './cache'
import { withTimeout } from './timeout'

const SCRAPE_TIMEOUT_MS = 8000
/** Same freshness the old /api/etf route had (Cache-Control max-age=900); every miss costs ScraperAPI credits. */
const CACHE_TTL_MS = 15 * 60_000

type Scrape = typeof scrapeBizportalEtf
type BizportalQuote = { price: number | null; name: string | null }

const cache = createTtlCache<BizportalQuote>(CACHE_TTL_MS)

/** Bizportal quotes unit values in agorot; "1,234.5" -> 12.345 ILS. */
export function parseUnitValueIls(text: string | null | undefined): number | null {
  const match = text?.match(/([\d,]+\.?\d*)/)
  if (!match) return null
  const agorot = parseFloat(match[1].replace(/,/g, ''))
  return agorot ? agorot / 100 : null
}

/** Successful quotes are cached for 15 minutes; failures are never cached so they retry. */
export async function fetchBizportalQuote(securityId: string, scrape: Scrape = scrapeBizportalEtf): Promise<BizportalQuote> {
  const cached = cache.get(securityId)
  if (cached) return cached
  try {
    const data = await withTimeout(scrape(securityId), SCRAPE_TIMEOUT_MS, 'Bizportal')
    const price = parseUnitValueIls(data.unitValueText)
    if (!price) return { price: null, name: null }
    const quote = { price, name: data.name }
    cache.set(securityId, quote)
    return quote
  } catch {
    return { price: null, name: null }
  }
}
