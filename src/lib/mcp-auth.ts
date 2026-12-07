import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import type { AuthInfo } from '@modelcontextprotocol/server'

/**
 * Verifies access tokens issued by the Supabase OAuth 2.1 server for the MCP endpoint.
 * A token is accepted only if ALL of these hold:
 *  - the signature matches Supabase's published public keys (JWKS)
 *  - issuer is this Supabase project's auth server, audience is "authenticated"
 *  - it is not expired
 *  - it has a user id (sub) and a client_id (i.e. it was issued through OAuth;
 *    ordinary website login sessions are NOT accepted here)
 * Never throws: any failure returns undefined (-> HTTP 401).
 */
export function createTokenVerifier(opts: { issuer: string; getKey: JWTVerifyGetKey }) {
  return async function verifyToken(_req: Request, bearerToken?: string): Promise<AuthInfo | undefined> {
    if (!bearerToken) return undefined
    try {
      const { payload } = await jwtVerify(bearerToken, opts.getKey, {
        issuer: opts.issuer,
        audience: 'authenticated',
        algorithms: ['ES256', 'RS256'],
        clockTolerance: 5,
      })
      if (typeof payload.sub !== 'string' || !payload.sub) return undefined
      if (payload.role !== 'authenticated') return undefined
      if (typeof payload.client_id !== 'string' || !payload.client_id) return undefined
      return {
        token: bearerToken,
        clientId: payload.client_id,
        scopes: [],
        expiresAt: payload.exp,
        extra: { userId: payload.sub },
      } as AuthInfo
    } catch {
      return undefined
    }
  }
}

export function getSupabaseAuthIssuer(): string {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/, '')}/auth/v1`
}

let cachedVerifier: ReturnType<typeof createTokenVerifier> | null = null
export function getProductionVerifier() {
  if (!cachedVerifier) {
    const issuer = getSupabaseAuthIssuer()
    cachedVerifier = createTokenVerifier({
      issuer,
      getKey: createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`)),
    })
  }
  return cachedVerifier
}

/** Tiny best-effort per-user rate limiter (in-memory; resets on cold start). */
const hits = new Map<string, number[]>()
export function rateLimited(key: string, max = 30, windowMs = 60_000): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= max) {
    hits.set(key, recent)
    return true
  }
  recent.push(now)
  hits.set(key, recent)
  return false
}
