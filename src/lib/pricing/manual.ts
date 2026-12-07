const MANUAL_PRICE_TTL_MINUTES = 15

interface ManualPriceFields {
  manual_price_override?: number | null
  manual_price_set_at?: string | null
}

/** A manual price override only counts for 15 minutes after it was set. */
export function activeManualPrice(asset: ManualPriceFields | null | undefined, now = Date.now()): number | null {
  if (!asset?.manual_price_override || !asset.manual_price_set_at) return null
  const minutesAgo = (now - new Date(asset.manual_price_set_at).getTime()) / 60000
  return minutesAgo < MANUAL_PRICE_TTL_MINUTES ? asset.manual_price_override : null
}
