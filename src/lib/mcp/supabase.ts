import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * A client that acts as the caller. Row-level security limits every query to this
 * user's rows, and OAuth tokens are blocked from writing at the database level.
 */
export function createUserClient(accessToken: string): SupabaseClient {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
}
