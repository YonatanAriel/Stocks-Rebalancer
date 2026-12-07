import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { getUsdIlsRate, PRICE_SOURCES } from '@/lib/pricing'
import { guarded } from '../guarded'
import { loadPortfolio } from '../portfolio-store'
import { fail, ok } from '../results'
import { round } from '../round'
import { portfolioNameSchema } from '../schemas'
import { isActive, isManualAsset, missingPrices, priceAssets, toRebalanceAssets, totalValue } from '../valuation'
import { buildPositions } from './position-report'

const output = z.object({
  portfolio: z.string(),
  currency: z.string(),
  total_value_ils: z.number(),
  usd_ils_rate: z.number(),
  target_sum_pct: z.number(),
  positions: z.array(
    z.object({
      ticker: z.string(),
      name: z.string().nullable(),
      units: z.number(),
      price_ils: z.number(),
      price_source: z.enum(PRICE_SOURCES).nullable(),
      value_ils: z.number(),
      current_pct: z.number(),
      target_pct: z.number(),
      drift_pp: z.number(),
      gap_ils: z.number(),
      gap_units: z.number(),
    })
  ),
  excluded_tickers: z.array(z.string()),
  notes: z.array(z.string()),
})

export function registerGetRebalance(server: McpServer) {
  server.registerTool(
    'get_rebalance',
    {
      title: 'Get allocation vs target',
      description:
        'Read-only. Live value of each ON position, current % vs target %, drift in percentage points, and the ILS / units gap to reach target at the current total (negative = overweight). Indicative only: the website rebalances by buying, never selling. Fails instead of guessing if any price is unavailable.',
      inputSchema: z.strictObject({ portfolio: portfolioNameSchema }),
      outputSchema: output,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    guarded('get_rebalance', 'prices', async ({ portfolio: name }, { supabase }) => {
      const portfolio = await loadPortfolio(supabase, name)
      if (!portfolio) return fail(name ? `No portfolio named "${name}".` : 'No portfolio found.')

      const active = portfolio.assets.filter(isActive)
      if (active.length === 0) return fail('The portfolio has no ON holdings.')

      const priced = await priceAssets(active, { allowStale: true })
      const missing = missingPrices(priced)
      if (missing.length > 0) return fail(`Price unavailable for: ${missing.join(', ')}. No allocation was computed.`)

      const assets = toRebalanceAssets(priced)
      const total = totalValue(assets)
      const targetSum = active.reduce((sum, a) => sum + a.target_percentage, 0)
      const notes: string[] = []
      for (const a of priced.filter((p) => p.source === 'last_known')) {
        notes.push(`${a.ticker}: no live price, using the last known price from ${a.staleAsOf ?? 'an earlier date'} (stale).`)
      }
      if (Math.round(targetSum * 100) !== 10000) notes.push(`Targets add up to ${round(targetSum)}%, so they were rescaled to 100%.`)

      return ok({
        portfolio: portfolio.name,
        currency: portfolio.currency,
        total_value_ils: round(total),
        usd_ils_rate: round((await getUsdIlsRate()).rate, 4),
        target_sum_pct: round(targetSum),
        positions: buildPositions(priced, assets, total),
        excluded_tickers: portfolio.assets.filter((a) => !isActive(a) && !isManualAsset(a)).map((a) => a.ticker),
        notes,
      })
    })
  )
}
