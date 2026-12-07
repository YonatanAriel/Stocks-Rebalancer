import type { Purchase, RebalanceAsset } from './types'

/** Targets are rescaled so they always add up to 100%. */
export function normalizationFactor(assets: RebalanceAsset[]): number {
  const sum = assets.reduce((total, a) => total + (a.target_percentage || 0), 0)
  return sum > 0 ? 100 / sum : 1
}

/** Unit price, falling back to value / units when no live price is known. */
export function unitPrice(asset: RebalanceAsset): number {
  return asset.price ?? (asset.shares_owned > 0 ? (asset.currentValue || 0) / asset.shares_owned : 0)
}

export function toPurchases(assets: RebalanceAsset[]): Purchase[] {
  const factor = normalizationFactor(assets)
  return assets.map((asset) => ({
    ticker: asset.ticker,
    targetPct: asset.target_percentage,
    normalizedTargetPct: asset.target_percentage * factor,
    price: unitPrice(asset),
    currentValue: asset.currentValue || 0,
    sharesToBuy: 0,
    cost: 0,
  }))
}
