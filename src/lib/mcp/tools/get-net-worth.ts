import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { PRICE_SOURCES } from '@/lib/pricing'
import { guarded } from '../guarded'
import { loadPortfolio } from '../portfolio-store'
import { fail, ok } from '../results'
import { round } from '../round'
import { portfolioNameSchema } from '../schemas'
import { isManualAsset, priceAssets } from '../valuation'

const output = z.object({
  portfolio: z.string(),
  currency: z.string(),
  total_ils: z.number(),
  holdings_ils: z.number(),
  manual_ils: z.number(),
  complete: z.boolean(),
  holdings: z.array(
    z.object({
      ticker: z.string(),
      name: z.string().nullable(),
      status: z.enum(['ON', 'OFF']),
      units: z.number(),
      price_ils: z.number().nullable(),
      price_source: z.enum(PRICE_SOURCES).nullable(),
      stale_as_of: z.string().nullable().optional(),
      value_ils: z.number().nullable(),
    })
  ),
  manual_assets: z.array(z.object({ label: z.string(), value_ils: z.number(), as_of: z.string().nullable() })),
  notes: z.array(z.string()),
})

export function registerGetNetWorth(server: McpServer) {
  server.registerTool(
    'get_net_worth',
    {
      title: 'Get net worth',
      description:
        "Read-only. How much money the user has in this site: every holding (ON and OFF) at its live price, plus the manual assets they typed in (pension, keren hishtalmut...), in ILS. Use this for 'how much money do I have'. If a price source is down the last known price is used and flagged stale; if even that is missing, complete is false and the total is a lower bound. Anything the user never entered here is not included.",
      inputSchema: z.strictObject({ portfolio: portfolioNameSchema }),
      outputSchema: output,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    guarded('get_net_worth', 'prices', async ({ portfolio: name }, { supabase }) => {
      const portfolio = await loadPortfolio(supabase, name)
      if (!portfolio) return fail(name ? `No portfolio named "${name}".` : 'No portfolio found.')

      const securities = portfolio.assets.filter((a) => !isManualAsset(a))
      const priced = await priceAssets(securities, { allowStale: true })
      const manual = portfolio.assets.filter(isManualAsset)

      const holdings = priced.map((a) => ({
        ticker: a.ticker,
        name: a.name,
        status: a.is_active ? ('ON' as const) : ('OFF' as const),
        units: a.shares_owned,
        price_ils: a.price === null ? null : round(a.price, 4),
        price_source: a.source,
        stale_as_of: a.source === 'last_known' ? (a.staleAsOf ?? null) : undefined,
        value_ils: a.price === null ? null : round(a.shares_owned * a.price),
      }))
      const holdingsTotal = holdings.reduce((sum, h) => sum + (h.value_ils ?? 0), 0)
      const manualTotal = manual.reduce((sum, a) => sum + (a.manual_value ?? 0), 0)

      const notes: string[] = []
      const unpriced = holdings.filter((h) => h.value_ils === null && h.units > 0).map((h) => h.ticker)
      if (unpriced.length > 0) notes.push(`No price available for ${unpriced.join(', ')}; they are NOT in the total, so it is a lower bound.`)
      for (const h of holdings.filter((x) => x.price_source === 'last_known')) {
        notes.push(`${h.ticker} uses a stale price (last live ${h.stale_as_of ?? 'earlier'}).`)
      }
      if (manual.length === 0) notes.push('No manual assets are entered, so pension / keren hishtalmut are not included.')

      return ok({
        portfolio: portfolio.name,
        currency: portfolio.currency,
        total_ils: round(holdingsTotal + manualTotal),
        holdings_ils: round(holdingsTotal),
        manual_ils: round(manualTotal),
        complete: unpriced.length === 0,
        holdings,
        manual_assets: manual.map((a) => ({ label: a.name ?? 'Manual asset', value_ils: round(a.manual_value ?? 0), as_of: a.manual_value_at })),
        notes,
      })
    })
  )
}
