import type { Buy, RebalanceAsset, RebalanceResult } from './types'

export type StrategyId = 'single_asset' | 'optimal_balance' | 'commission_optimized'

export interface Strategy {
  id: StrategyId
  buys: Buy[]
  invested: number
  commission: number
  leftover: number
  /** Share of the portfolio each position would hold afterwards, in percent. */
  allocationAfter: { ticker: string; pct: number }[]
}

function allocationAfter(assets: RebalanceAsset[], totalValue: number, buys: Buy[], invested: number) {
  const newTotal = totalValue + invested
  return assets.map((asset) => {
    const added = buys.find((b) => b.ticker === asset.ticker)?.cost ?? 0
    return { ticker: asset.ticker, pct: newTotal > 0 ? (((asset.currentValue ?? 0) + added) / newTotal) * 100 : 0 }
  })
}

/** Flattens the three raw strategy results into one comparable shape. */
export function summarizeStrategies(result: RebalanceResult, assets: RebalanceAsset[], totalValue: number): Strategy[] {
  const { singleBuy } = result
  const single: Buy[] = singleBuy.sharesToBuy > 0 ? [singleBuy] : []
  const optimal = result.optimalBuys.filter((b) => b.sharesToBuy > 0)
  const raw: Omit<Strategy, 'allocationAfter'>[] = [
    { id: 'single_asset', buys: single, invested: singleBuy.cost, commission: result.singleCommission, leftover: result.singleLeftover },
    { id: 'optimal_balance', buys: optimal, invested: result.optimalSpent, commission: result.optimalCommission, leftover: result.optimalLeftover },
    {
      id: 'commission_optimized',
      buys: result.commissionOptimizedBuys,
      invested: result.commissionOptimizedSpent,
      commission: result.commissionOptimizedCommission,
      leftover: result.commissionOptimizedLeftover,
    },
  ]
  return raw.map((s) => ({ ...s, allocationAfter: allocationAfter(assets, totalValue, s.buys, s.invested) }))
}
