import { scrapeBizportalEtf } from '../scrapeBizportalEtf'
import { withTimeout } from './timeout'

const SCRAPE_TIMEOUT_MS = 8000

/** Bizportal quotes unit values in agorot; "1,234.5" -> 12.345 ILS. */
export function parseUnitValueIls(text: string | null | undefined): number | null {
  const match = text?.match(/([\d,]+\.?\d*)/)
  if (!match) return null
  const agorot = parseFloat(match[1].replace(/,/g, ''))
  return agorot ? agorot / 100 : null
}

export async function fetchBizportalQuote(securityId: string): Promise<{ price: number | null; name: string | null }> {
  try {
    const data = await withTimeout(scrapeBizportalEtf(securityId), SCRAPE_TIMEOUT_MS, 'Bizportal')
    const price = parseUnitValueIls(data.unitValueText)
    return price ? { price, name: data.name } : { price: null, name: null }
  } catch {
    return { price: null, name: null }
  }
}
