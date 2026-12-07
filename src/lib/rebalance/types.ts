/** The minimal shape the rebalance maths needs. The UI's `AssetWithValue` satisfies it. */
export interface RebalanceAsset {
  ticker: string
  target_percentage: number
  shares_owned: number
  price: number | null
  currentValue: number | null
}

export interface Buy {
  ticker: string
  targetPct: number
  sharesToBuy: number
  cost: number
  commission: number
}

export interface SingleBuy extends Buy {
  price: number
}

export interface RebalanceResult {
  optimalBuys: Buy[]
  optimalSpent: number
  optimalCommission: number
  optimalLeftover: number
  singleBuy: SingleBuy
  singleCommission: number
  singleLeftover: number
  commissionOptimizedBuys: Buy[]
  commissionOptimizedSpent: number
  commissionOptimizedCommission: number
  commissionOptimizedLeftover: number
}

export interface CommissionRule {
  percentage: number
  minimum: number
}

/** A position that can still receive money during allocation. */
export interface Purchase {
  ticker: string
  targetPct: number
  normalizedTargetPct: number
  price: number
  currentValue: number
  sharesToBuy: number
  cost: number
}
