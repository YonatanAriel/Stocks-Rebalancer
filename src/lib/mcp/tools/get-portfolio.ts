import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { guarded } from '../guarded'
import { loadPortfolios } from '../portfolio-store'
import { ok } from '../results'

const output = z.object({
  portfolios: z.array(
    z.object({
      name: z.string(),
      currency: z.string(),
      commission_percentage: z.number(),
      commission_minimum: z.number(),
      assets: z.array(
        z.object({
          ticker: z.string(),
          name: z.string().nullable(),
          units: z.number(),
          target_percent: z.number(),
          status: z.enum(['ON', 'OFF']),
        })
      ),
    })
  ),
})

export function registerGetPortfolio(server: McpServer) {
  server.registerTool(
    'get_portfolio',
    {
      title: 'Get portfolio',
      description:
        "Read-only. The signed-in user's portfolios and holdings (ticker, name, units, target %, ON/OFF status). No prices or values - use get_rebalance for those.",
      inputSchema: z.strictObject({}),
      outputSchema: output,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    guarded('get_portfolio', 'read', async (_args, { supabase }) => {
      const portfolios = await loadPortfolios(supabase)
      return ok({
        portfolios: portfolios.map((p) => ({
          name: p.name,
          currency: p.currency,
          commission_percentage: p.commission_percentage,
          commission_minimum: p.commission_minimum,
          assets: p.assets.map((a) => ({
            ticker: a.ticker,
            name: a.name,
            units: a.shares_owned,
            target_percent: a.target_percentage,
            status: a.is_active ? ('ON' as const) : ('OFF' as const),
          })),
        })),
      })
    })
  )
}
