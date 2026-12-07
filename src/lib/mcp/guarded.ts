import type { CallToolResult, ServerContext } from '@modelcontextprotocol/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { LIMITS, rateLimited, type LimitBucket } from './rate-limit'
import { fail } from './results'
import { createUserClient } from './supabase'

export interface Caller {
  userId: string
  clientId: string | undefined
  supabase: SupabaseClient
}

/**
 * Wraps a tool body with the checks every tool needs: a verified user, a rate limit,
 * a database client that acts as that user, error containment and an audit log line.
 */
export function guarded<Args>(
  tool: string,
  bucket: LimitBucket,
  run: (args: Args, caller: Caller) => Promise<CallToolResult>
) {
  return async (args: Args, ctx: ServerContext): Promise<CallToolResult> => {
    const auth = ctx.http?.authInfo
    const userId = (auth?.extra as { userId?: string } | undefined)?.userId
    if (!auth?.token || !userId) return fail('Not authorized.')
    if (rateLimited(`${userId}:${bucket}`, LIMITS[bucket].max)) return fail('Rate limit reached. Try again in a minute.')

    let succeeded = false
    try {
      const result = await run(args, { userId, clientId: auth.clientId, supabase: createUserClient(auth.token) })
      succeeded = !result.isError
      return result
    } catch {
      return fail('Something went wrong. Try again in a moment.')
    } finally {
      console.log(JSON.stringify({ evt: 'mcp_tool', tool, user: userId, client: auth.clientId, ok: succeeded }))
    }
  }
}
