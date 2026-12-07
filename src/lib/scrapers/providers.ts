/**
 * Scraping APIs that can fetch a page through an Israeli IP (Bizportal blocks data-centre addresses).
 * Each provider is used only when its env var holds a key, always over HTTPS, and only for public page URLs.
 * Parameters follow each provider's current documentation (checked Dec 2026).
 */
export interface ScraperProvider {
  name: string
  envVar: string
  requestUrl: (target: string, key: string) => string
}

const query = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams(params)}`

export const SCRAPER_PROVIDERS: readonly ScraperProvider[] = [
  {
    name: 'scraperapi',
    envVar: 'SCRAPER_API_KEY',
    requestUrl: (url, key) => query('https://api.scraperapi.com/', { api_key: key, url, country_code: 'il' }),
  },
  {
    name: 'scrapingant', // free plan: 10,000 credits/month
    envVar: 'SCRAPINGANT_API_KEY',
    requestUrl: (url, key) => query('https://api.scrapingant.com/v2/general', { 'x-api-key': key, url, browser: 'false', proxy_country: 'IL' }),
  },
  {
    name: 'scrapedo', // free plan: 1,000 credits/month
    envVar: 'SCRAPEDO_TOKEN',
    requestUrl: (url, key) => query('https://api.scrape.do/', { token: key, url, geoCode: 'il' }),
  },
  {
    name: 'scrapingbee', // free trial: 1,000 credits
    envVar: 'SCRAPINGBEE_API_KEY',
    requestUrl: (url, key) => query('https://app.scrapingbee.com/api/v1/', { api_key: key, url, country_code: 'il', premium_proxy: 'true', render_js: 'false' }),
  },
]
