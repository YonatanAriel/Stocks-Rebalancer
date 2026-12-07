import { createClient } from '@/utils/supabase/server'
import { rateLimited } from '@/lib/mcp/rate-limit'

/** Server actions and API routes are public HTTP endpoints: always verify the caller. */
export async function requireUser(bucket?: { name: string; max: number }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')
  if (bucket && rateLimited(`${user.id}:${bucket.name}`, bucket.max)) throw new Error('Rate limit reached. Try again in a minute.')
  return { supabase, user }
}
