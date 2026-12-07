import { activeManualPrice, resolvePrices, type PriceSource } from '@/lib/pricing'
import type { RebalanceAsset } from '@/lib/rebalance'
import type { StoredAsset } from './portfolio-store'

export interface PricedAsset extends StoredAsset {
  price: number | null
  source: PriceSource | null
  /** When the remembered price was last live (only with source 'last_known'). */
  staleAsOf?: string | null
}

export const isManualAsset = (asset: StoredAsset) => asset.kind === 'manual'

/**
 * Prices every asset. Manual assets use their typed-in value and are never looked up. Otherwise a fresh manual
 * override wins, then the live lookup; with `allowStale` the last remembered live price is the final fallback.
 */
export async function priceAssets(assets: StoredAsset[], opts: { allowStale?: boolean } = {}): Promise<PricedAsset[]> {
  const needLive = assets
    .filter((a) => !isManualAsset(a) && activeManualPrice(a) === null)
    .map(({ ticker, name }) => ({ ticker, name }))
  const live = await resolvePrices(needLive)
  return assets.map((asset) => {
    if (isManualAsset(asset)) return { ...asset, price: asset.manual_value, source: 'manual' as const }
    const manual = activeManualPrice(asset)
    if (manual !== null) return { ...asset, price: manual, source: 'manual' as const }
    const quote = live.get(asset.ticker)
    if (quote?.price == null && opts.allowStale && asset.last_price) {
      return { ...asset, price: asset.last_price, source: 'last_known' as const, staleAsOf: asset.last_price_at }
    }
    return { ...asset, name: asset.name ?? quote?.name ?? null, price: quote?.price ?? null, source: quote?.source ?? null }
  })
}

export const isActive = (asset: StoredAsset) => asset.is_active !== false

export const missingPrices = (assets: PricedAsset[]) => assets.filter((a) => a.price === null).map((a) => a.ticker)

export function toRebalanceAssets(assets: PricedAsset[]): RebalanceAsset[] {
  return assets.map((a) => ({
    ticker: a.ticker,
    target_percentage: a.target_percentage,
    shares_owned: a.shares_owned,
    price: a.price,
    currentValue: a.price === null ? null : a.shares_owned * a.price,
  }))
}

export const totalValue = (assets: RebalanceAsset[]) => assets.reduce((sum, a) => sum + (a.currentValue ?? 0), 0)
