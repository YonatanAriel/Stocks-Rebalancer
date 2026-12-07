import { fillByDeficit, fillByDeviation } from './greedy'
import { calculateCommission } from './commission'
import { toPurchases } from './targets'
import type { Buy, CommissionRule, RebalanceAsset } from './types'

/** Option B: the allocation closest to the target percentages. */
export function optimalAllocation(assets: RebalanceAsset[], totalValue: number, cash: number, rule: CommissionRule) {
  const purchases = toPurchases(assets)
  const budget = { cash, totalValue }
  const afterDeficit = fillByDeficit(purchases, budget)
  const leftover = fillByDeviation(purchases, budget, afterDeficit)

  const buys: Buy[] = purchases.map((p) => ({
    ticker: p.ticker,
    targetPct: p.targetPct,
    sharesToBuy: p.sharesToBuy,
    cost: p.cost,
    commission: p.cost > 0 ? calculateCommission(p.cost, rule, p.ticker) : 0,
  }))

  return {
    optimalBuys: buys,
    optimalSpent: buys.reduce((sum, b) => sum + b.cost, 0),
    optimalCommission: buys.reduce((sum, b) => sum + b.commission, 0),
    optimalLeftover: leftover,
  }
}
