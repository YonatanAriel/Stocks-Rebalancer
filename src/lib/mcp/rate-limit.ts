/** Best-effort per-user limiter kept in memory (resets on cold start). */
const hits = new Map<string, number[]>()

export function rateLimited(key: string, max: number, windowMs = 60_000): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  const blocked = recent.length >= max
  if (!blocked) recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k)
  return blocked
}

/** Reads are cheap; "prices" calls trigger outbound scraping so they get a tighter budget. */
export const LIMITS = {
  read: { max: 30 },
  prices: { max: 6 },
} as const

export type LimitBucket = keyof typeof LIMITS
