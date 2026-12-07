import { normalizationFactor, type RebalanceAsset } from '@/lib/rebalance'
import { round } from '../round'
import type { PricedAsset } from '../valuation'

/** Where each ON position stands against its target, using the same normalisation as the website. */
export function buildPositions(priced: PricedAsset[], rebalanceAssets: RebalanceAsset[], total: number) {
  const factor = normalizationFactor(rebalanceAssets)
  return priced.map((asset, i) => {
    const value = rebalanceAssets[i].currentValue ?? 0
    const price = asset.price ?? 0
    const currentPct = total > 0 ? (value / total) * 100 : 0
    const targetPct = asset.target_percentage * factor
    const gapIls = (targetPct / 100) * total - value
    return {
      ticker: asset.ticker,
      name: asset.name,
      units: asset.shares_owned,
      price_ils: round(price, 4),
      price_source: asset.source,
      value_ils: round(value),
      current_pct: round(currentPct),
      target_pct: round(targetPct),
      drift_pp: round(currentPct - targetPct),
      gap_ils: round(gapIls),
      gap_units: price > 0 ? round(gapIls / price) : 0,
    }
  })
}
