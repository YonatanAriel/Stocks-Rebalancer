import { createMcpHandler, withMcpAuth } from 'mcp-handler'
import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { getProductionVerifier, rateLimited } from '@/lib/mcp-auth'

export const dynamic = 'force-dynamic'

const mcpHandler = createMcpHandler(
  (server) => {
    server.registerTool(
      'get_portfolio',
      {
        title: 'Get portfolio',
        description:
          'Read-only. Returns the signed-in user\'s portfolios and holdings (ticker, name, units owned, target %, ON/OFF status) from the Stocks Rebalancer. It does not return prices or live values and cannot change anything.',
        inputSchema: z.object({}).strict(),
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
      },
      async (_args, ctx) => {
        const auth = ctx.http?.authInfo
        const token = auth?.token
        const userId = (auth?.extra as { userId?: string } | undefined)?.userId
        if (!token || !userId) {
          return { isError: true, content: [{ type: 'text', text: 'Not authorized.' }] }
        }
        if (rateLimited(userId)) {
          return { isError: true, content: [{ type: 'text', text: 'Rate limit reached. Try again in a minute.' }] }
        }

        // The database is queried with the caller's own token, so row-level security
        // limits results to this user's rows, and OAuth tokens are read-only at the DB.
        const supabase = createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          {
            auth: { persistSession: false, autoRefreshToken: false },
            global: { headers: { Authorization: `Bearer ${token}` } },
          }
        )

        const { data, error } = await supabase
          .from('portfolios')
          .select(
            'name, currency, commission_percentage, commission_minimum, assets(ticker, name, shares_owned, target_percentage, is_active, display_order)'
          )
          .order('created_at', { ascending: true })
          .limit(20)

        console.log(JSON.stringify({ evt: 'mcp_tool', tool: 'get_portfolio', user: userId, client: auth?.clientId, ok: !error }))

        if (error) {
          return { isError: true, content: [{ type: 'text', text: 'Could not read the portfolio.' }] }
        }

        const portfolios = (data ?? []).map((p) => ({
          name: p.name,
          currency: p.currency,
          commission_percentage: p.commission_percentage,
          commission_minimum: p.commission_minimum,
          assets: [...(p.assets ?? [])]
            .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
            .map((a) => ({
              ticker: a.ticker,
              name: a.name,
              units: a.shares_owned,
              target_percent: a.target_percentage,
              status: a.is_active ? 'ON' : 'OFF',
            })),
        }))

        return { content: [{ type: 'text', text: JSON.stringify({ portfolios }, null, 2) }] }
      }
    )
  },
  { serverInfo: { name: 'stocks-rebalancer', version: '1.0.0' } }
)

const handler = withMcpAuth(mcpHandler, (req, token) => getProductionVerifier()(req, token), {
  required: true,
})

export { handler as GET, handler as POST }
