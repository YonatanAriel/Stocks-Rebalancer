import { createMcpHandler, withMcpAuth } from 'mcp-handler'
import { getProductionVerifier } from '@/lib/mcp/auth'
import { registerTools } from '@/lib/mcp/tools'

export const dynamic = 'force-dynamic'
// Live price lookups scrape several sources, so allow more than the platform default.
export const maxDuration = 60

const mcpHandler = createMcpHandler(registerTools, { serverInfo: { name: 'stocks-rebalancer', version: '1.1.0' } })

const handler = withMcpAuth(mcpHandler, (req, token) => getProductionVerifier()(req, token), { required: true })

export { handler as GET, handler as POST }
