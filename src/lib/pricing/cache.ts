/** Tiny in-memory TTL cache (per server instance, size-bounded) to avoid hammering price sources. */
export function createTtlCache<T>(ttlMs: number, maxEntries = 500) {
  const entries = new Map<string, { value: T; expires: number }>()
  return {
    get(key: string): T | undefined {
      const hit = entries.get(key)
      if (!hit) return undefined
      if (hit.expires < Date.now()) {
        entries.delete(key)
        return undefined
      }
      return hit.value
    },
    set(key: string, value: T) {
      // Keys come from user-chosen tickers/names: bound memory by dropping the oldest entries.
      if (entries.size >= maxEntries && !entries.has(key)) {
        const oldest = entries.keys().next().value
        if (oldest !== undefined) entries.delete(oldest)
      }
      entries.set(key, { value, expires: Date.now() + ttlMs })
    },
  }
}
