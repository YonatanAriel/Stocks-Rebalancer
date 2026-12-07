import { protectedResourceHandler, metadataCorsOptionsRequestHandler } from 'mcp-handler'
import { getSupabaseAuthIssuer } from '@/lib/mcp/auth'

export const dynamic = 'force-dynamic'

// Tells MCP clients (Claude) which authorization server issues tokens for /api/mcp.
const handler = (req: Request) =>
  protectedResourceHandler({ authServerUrls: [getSupabaseAuthIssuer()] })(req)

const optionsHandler = metadataCorsOptionsRequestHandler()

export { handler as GET, optionsHandler as OPTIONS }
