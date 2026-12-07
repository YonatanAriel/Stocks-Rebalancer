import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { calculateRebalance, summarizeStrategies } from '@/lib/rebalance'
import { guarded } from '../guarded'
import { loadPortfolio } from '../portfolio-store'
import { fail, ok } from '../results'
import { round } from '../round'
import { portfolioNameSchema } from '../schemas'
import { isActive, missingPrices, priceAssets, toRebalanceAssets, totalValue } from '../valuation'

const MAX_CASH_ILS = 1_000_000_000
// The allocation buys one unit at a time, so bound the work: huge cash over tiny prices would run for minutes.
const MAX_UNITS = 100_000

const input = z.strictObject({
  cash_ils: z.number().positive().max(MAX_CASH_ILS).describe('New money to invest, in ILS'),
  portfolio: portfolioNameSchema,
})

const output = z.object({
  portfolio: z.string(),
  cash_ils: z.number(),
  strategies: z.array(
    z.object({
      id: z.enum(['single_asset', 'optimal_balance', 'commission_optimized']),
      buys: z.array(z.object({ ticker: z.string(), units: z.number(), cost_ils: z.number(), commission_ils: z.number() })),
      invested_ils: z.number(),
      commission_ils: z.number(),
      leftover_ils: z.number(),
      allocation_after: z.array(z.object({ ticker: z.string(), pct: z.number() })),
    })
  ),
})

export function registerSimulateDeposit(server: McpServer) {
  server.registerTool(
    'simulate_deposit',
    {
      title: 'Simulate a deposit',
      description:
        'Read-only what-if. Given new cash in ILS, returns the three buy-only strategies the website offers (single asset, optimal balance, commission-optimized) with units, cost, commission, leftover and the resulting allocation. Nothing is bought or saved.',
      inputSchema: input,
      outputSchema: output,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    },
    guarded('simulate_deposit', 'prices', async ({ cash_ils, portfolio: name }, { supabase }) => {
      const portfolio = await loadPortfolio(supabase, name)
      if (!portfolio) return fail(name ? `No portfolio named "${name}".` : 'No portfolio found.')

      const active = portfolio.assets.filter(isActive)
      const priced = await priceAssets(active)
      const missing = missingPrices(priced)
      if (missing.length > 0) return fail(`Price unavailable for: ${missing.join(', ')}. No simulation was run.`)

      const assets = toRebalanceAssets(priced)
      const cheapest = Math.min(...assets.map((a) => a.price ?? 0).filter((p) => p > 0))
      if (cash_ils / cheapest > MAX_UNITS) return fail('That amount is too large relative to the unit prices. Try a smaller amount.')

      const total = totalValue(assets)
      const result = calculateRebalance(assets, total, cash_ils, portfolio.commission_percentage, portfolio.commission_minimum)
      if (!result) return fail('Nothing to simulate: the portfolio has no ON holdings.')

      return ok({
        portfolio: portfolio.name,
        cash_ils: round(cash_ils),
        strategies: summarizeStrategies(result, assets, total).map((s) => ({
          id: s.id,
          buys: s.buys.map((b) => ({ ticker: b.ticker, units: b.sharesToBuy, cost_ils: round(b.cost), commission_ils: round(b.commission) })),
          invested_ils: round(s.invested),
          commission_ils: round(s.commission),
          leftover_ils: round(s.leftover),
          allocation_after: s.allocationAfter.map((a) => ({ ticker: a.ticker, pct: round(a.pct) })),
        })),
      })
    })
  )
}
