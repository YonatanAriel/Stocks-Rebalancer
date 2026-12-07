import { calculateCommission } from './commission'
import { normalizationFactor } from './targets'
import type { CommissionRule, RebalanceAsset, SingleBuy } from './types'

const impliedPrice = (a: RebalanceAsset) =>
  a.price === null && a.shares_owned > 0 && (a.currentValue || 0) > 0 ? (a.currentValue || 0) / a.shares_owned : a.price

/** Option A: put everything into the single most under-weight position. */
export function singleAssetEntry(assets: RebalanceAsset[], totalValue: number, cash: number, rule: CommissionRule) {
  const factor = normalizationFactor(assets)
  const byDeviation = assets
    .map((asset) => {
      const currentPct = totalValue > 0 ? ((asset.currentValue ?? 0) / totalValue) * 100 : 0
      return { asset, deviation: asset.target_percentage * factor - currentPct }
    })
    .sort((a, b) => b.deviation - a.deviation)
    .map((d) => d.asset)

  const affordable = byDeviation.find((a) => {
    const p = impliedPrice(a)
    return p !== null && p > 0 && p <= cash
  })
  const chosen = affordable ?? byDeviation[0]
  const price = affordable
    ? (impliedPrice(affordable) as number)
    : (chosen.price ?? (chosen.shares_owned > 0 && (chosen.currentValue || 0) > 0 ? (chosen.currentValue || 0) / chosen.shares_owned : 0))

  const shares = price > 0 ? Math.floor(cash / price) : 0
  const cost = price > 0 ? shares * price : 0
  const commission = cost > 0 ? calculateCommission(cost, rule, chosen.ticker) : 0
  const singleBuy: SingleBuy = {
    ticker: chosen.ticker,
    targetPct: chosen.target_percentage,
    price: price || 0,
    sharesToBuy: shares,
    cost,
    commission,
  }
  return { singleBuy, singleCommission: commission, singleLeftover: cash - cost }
}
