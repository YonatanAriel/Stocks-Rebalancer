/** Tiny in-memory TTL cache (per server instance) to avoid hammering price sources. */
export function createTtlCache<T>(ttlMs: number) {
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
      entries.set(key, { value, expires: Date.now() + ttlMs })
    },
  }
}
