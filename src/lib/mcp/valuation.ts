import { activeManualPrice, resolvePrices, type PriceSource } from '@/lib/pricing'
import type { RebalanceAsset } from '@/lib/rebalance'
import type { StoredAsset } from './portfolio-store'

export interface PricedAsset extends StoredAsset {
  price: number | null
  source: PriceSource | null
}

/** Prices every asset: a fresh manual override wins, otherwise the live lookup. */
export async function priceAssets(assets: StoredAsset[]): Promise<PricedAsset[]> {
  const needLive = assets.filter((a) => activeManualPrice(a) === null).map(({ ticker, name }) => ({ ticker, name }))
  const live = await resolvePrices(needLive)
  return assets.map((asset) => {
    const manual = activeManualPrice(asset)
    if (manual !== null) return { ...asset, price: manual, source: 'manual' as const }
    const quote = live.get(asset.ticker)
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
