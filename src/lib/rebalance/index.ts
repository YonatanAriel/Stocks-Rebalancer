import { commissionOptimizedAllocation } from './commission-optimized'
import { optimalAllocation } from './optimal'
import { singleAssetEntry } from './single-buy'
import type { CommissionRule, RebalanceAsset, RebalanceResult } from './types'

export type { Buy, CommissionRule, RebalanceAsset, RebalanceResult } from './types'
export { calculateCommission } from './commission'
export { normalizationFactor } from './targets'
export { summarizeStrategies } from './strategies'
export type { Strategy, StrategyId } from './strategies'

/**
 * Computes the three buy-only strategies for investing `cash` into a portfolio.
 * Returns null when there is nothing to invest or nothing to buy into.
 */
export function calculateRebalance(
  assets: RebalanceAsset[],
  totalValue: number,
  cash: number,
  commissionPercentage = 0,
  commissionMinimum = 0
): RebalanceResult | null {
  if (cash <= 0 || assets.length === 0) return null
  const rule: CommissionRule = { percentage: commissionPercentage, minimum: commissionMinimum }
  return {
    ...optimalAllocation(assets, totalValue, cash, rule),
    ...singleAssetEntry(assets, totalValue, cash, rule),
    ...commissionOptimizedAllocation(assets, totalValue, cash, rule),
  }
}
