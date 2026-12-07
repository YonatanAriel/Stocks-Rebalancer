import { withTimeout } from './timeout'

export interface GoogleQuote {
  price: number | null
  currency: string | null
  name: string | null
}

const REQUEST_TIMEOUT_MS = 6000
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Exchanges to try, most likely first (Israeli numeric ids live on TLV). */
export function candidateExchanges(ticker: string): string[] {
  return [/^\d+$/.test(ticker) ? 'TLV' : 'NASDAQ', 'NYSE', 'NYSEARCA', 'NYSEAMERICAN', 'BATS', 'TLV']
}

const quoteBlock = (ticker: string, exchange: string) =>
  new RegExp(`\\["${escapeRegExp(ticker)}","${exchange}"\\],"([^"]*)",\\d+,"([A-Z]{3})",\\[([\\d.]+),`)

/**
 * Google serves a generic page when the exchange is wrong. The right page either names the quote in its
 * canonical link or (some responses carry no canonical at all) contains the exact ticker/exchange price block.
 */
export function isPageForQuote(html: string, ticker: string, exchange: string): boolean {
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] ?? ''
  return canonical.includes(`/quote/${ticker}:${exchange}`) || quoteBlock(ticker, exchange).test(html)
}

export function parseQuotePage(html: string, ticker: string, exchange: string): GoogleQuote {
  const nameMatch = html.match(/<div class="zz3gNc">([^<]+)<\/div>/) ?? html.match(/<div class="yf_ticker_name">([^<]+)<\/div>/)
  const name = nameMatch ? nameMatch[1] : null

  // Anchor on the exact ["TICKER","EXCHANGE"],"name",n,"CUR",[price block so unrelated arrays (dates) can't match.
  const anchored = html.match(quoteBlock(ticker, exchange))
  if (anchored) return { currency: anchored[2], price: parseFloat(anchored[3]), name }

  const loose = html.match(new RegExp(`\\["${escapeRegExp(ticker)}:[^"]+",([\\d.]+)`))
  if (loose) return { price: parseFloat(loose[1]), currency: null, name }

  const price = html.match(/class="YMlKec fxKbKc">[^0-9]*([\d,.]+)/)
  if (price) {
    const currency = html.match(/data-currency-code="([^"]+)"/)?.[1] ?? null
    return { price: parseFloat(price[1].replace(/,/g, '')), currency, name }
  }
  return { price: null, currency: null, name }
}

async function fetchPage(ticker: string, exchange: string): Promise<string | null> {
  const sourceUrl = `https://www.google.com/finance/quote/${encodeURIComponent(ticker)}:${exchange}`
  const apiKey = process.env.SCRAPER_API_KEY
  const url = apiKey ? `https://api.scraperapi.com/?api_key=${apiKey}&url=${encodeURIComponent(sourceUrl)}` : sourceUrl
  const init: RequestInit & { next?: { revalidate: number } } = {
    next: { revalidate: 60 },
    ...(apiKey ? {} : { headers: { 'User-Agent': USER_AGENT, 'Accept-Language': 'en-US,en;q=0.9' } }),
  }
  const response = await withTimeout(fetch(url, init), REQUEST_TIMEOUT_MS, 'Google Finance')
  return response.ok ? response.text() : null
}

export async function fetchGoogleQuote(ticker: string): Promise<GoogleQuote> {
  try {
    for (const exchange of candidateExchanges(ticker)) {
      const html = await fetchPage(ticker, exchange)
      if (html && isPageForQuote(html, ticker, exchange)) return parseQuotePage(html, ticker, exchange)
    }
  } catch {
    // treated as "no price" so the next source is tried
  }
  return { price: null, currency: null, name: null }
}
