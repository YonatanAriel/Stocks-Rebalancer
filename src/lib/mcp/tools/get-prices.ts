import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { getUsdIlsRate, PRICE_SOURCES } from '@/lib/pricing'
import { guarded } from '../guarded'
import { loadPortfolio } from '../portfolio-store'
import { ok } from '../results'
import { round } from '../round'
import { MAX_TICKERS, tickerSchema } from '../schemas'
import { isActive, priceAssets } from '../valuation'

const input = z.strictObject({
  tickers: z
    .array(tickerSchema)
    .min(1)
    .max(MAX_TICKERS)
    .optional()
    .describe('Tickers to price. Defaults to the ON holdings of your first portfolio.'),
})

const output = z.object({
  usd_ils_rate: z.number(),
  usd_ils_rate_is_live: z.boolean(),
  prices: z.array(
    z.object({
      ticker: z.string(),
      name: z.string().nullable(),
      price_ils: z.number().nullable(),
      source: z.enum(PRICE_SOURCES).nullable(),
      stale_as_of: z.string().nullable().optional(),
    })
  ),
})

export function registerGetPrices(server: McpServer) {
  server.registerTool(
    'get_prices',
    {
      title: 'Get live prices',
      description:
        'Read-only. Current unit price in ILS for your holdings or for specific tickers, with the source used. A price of null means no source could provide one - never guess it. source last_known means every live source failed and this is the last price seen (stale_as_of): say it is stale.',
      inputSchema: input,
      outputSchema: output,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    guarded('get_prices', 'prices', async ({ tickers }, { supabase }) => {
      const portfolio = await loadPortfolio(supabase)
      const owned = portfolio?.assets ?? []
      const wanted = tickers?.map((t) => t.toUpperCase()) ?? owned.filter(isActive).map((a) => a.ticker)

      const known = new Map(owned.map((a) => [a.ticker, a]))
      const assets = wanted.map(
        (ticker) =>
          known.get(ticker) ?? {
            ticker,
            name: null,
            shares_owned: 0,
            target_percentage: 0,
            is_active: true,
            display_order: 0,
            manual_price_override: null,
            manual_price_set_at: null,
            kind: 'security' as const,
            manual_value: null,
            manual_value_at: null,
            last_price: null,
            last_price_at: null,
          }
      )
      const [priced, fx] = await Promise.all([priceAssets(assets, { allowStale: true }), getUsdIlsRate()])

      return ok({
        usd_ils_rate: round(fx.rate, 4),
        usd_ils_rate_is_live: fx.live,
        prices: priced.map((a) => ({
          ticker: a.ticker,
          name: a.name,
          price_ils: a.price === null ? null : round(a.price, 4),
          source: a.source,
          stale_as_of: a.source === 'last_known' ? (a.staleAsOf ?? null) : undefined,
        })),
      })
    })
  )
}
