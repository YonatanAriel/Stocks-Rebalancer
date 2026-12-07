import { breakevenAmount, calculateCommission } from './commission'
import { fillByDeviation } from './greedy'
import { toPurchases } from './targets'
import type { Buy, CommissionRule, Purchase, RebalanceAsset } from './types'

/** Trying every count is quadratic work; portfolios have a handful of buy candidates. */
const MAX_CANDIDATE_COUNTS = 25

const squaredDeviation = (p: Purchase, total: number) => {
  const pct = total > 0 ? ((p.currentValue + p.cost) / total) * 100 : 0
  return (pct - p.normalizedTargetPct) ** 2
}

/** Simulates buying the first `count` candidates, each funded up to the breakeven amount. */
function simulate(candidates: Purchase[], count: number, totalValue: number, cash: number, breakeven: number) {
  const trial = candidates.slice(0, count).map((c) => ({ ...c, cost: 0, sharesToBuy: 0 }))
  let remaining = cash
  for (const p of trial) {
    const cost = Math.ceil(breakeven / p.price) * p.price
    if (cost > remaining) continue
    p.cost = cost
    remaining -= cost
  }
  remaining = fillByDeviation(trial, { cash, totalValue }, remaining)
  const total = totalValue + (cash - remaining)
  return { count, leftover: remaining, deviation: trial.reduce((sum, p) => sum + squaredDeviation(p, total), 0) }
}

function chooseCount(candidates: Purchase[], totalValue: number, cash: number, breakeven: number) {
  const affordable = Math.floor(cash / breakeven)
  if (affordable === 0) return 1
  const results = []
  for (let count = 1; count <= Math.min(affordable, candidates.length, MAX_CANDIDATE_COUNTS); count++) {
    results.push(simulate(candidates, count, totalValue, cash, breakeven))
  }
  let best = results[0]
  for (const r of results) {
    if (r.deviation < best.deviation || (Math.abs(r.deviation - best.deviation) < 0.01 && r.leftover < best.leftover)) best = r
  }
  return best.count
}

/** Option C: fewer, larger purchases so the flat minimum commission is not wasted. */
export function commissionOptimizedAllocation(
  assets: RebalanceAsset[],
  totalValue: number,
  cash: number,
  rule: CommissionRule
) {
  const budget = { cash, totalValue }
  const target = (cash + totalValue)
  const candidates = toPurchases(assets)
    .map((p) => ({ p, deficit: target * (p.normalizedTargetPct / 100) - p.currentValue }))
    .filter(({ p, deficit }) => p.price > 0 && deficit > 0 && p.price <= cash)
    .sort((a, b) => b.deficit - a.deficit)
    .map(({ p }) => p)

  if (candidates.length === 0) return emptyResult(cash)

  const breakeven = breakevenAmount(rule)
  const hasBreakeven = breakeven !== Infinity && breakeven !== 0
  const selected = hasBreakeven ? candidates.slice(0, chooseCount(candidates, totalValue, cash, breakeven)) : candidates

  let remaining = cash
  let funded = false
  if (hasBreakeven) {
    for (const p of selected) {
      // Round up so the purchase actually reaches the breakeven amount (rounding down never does).
      const shares = Math.ceil(breakeven / p.price)
      const cost = shares * p.price
      if (remaining >= cost) {
        p.sharesToBuy = shares
        p.cost = cost
        remaining -= cost
        funded = true
      }
    }
  }
  // Only restrict to funded positions if some were funded; otherwise spend normally instead of buying nothing.
  remaining = fillByDeviation(selected, budget, remaining, funded)

  const buys: Buy[] = selected
    .filter((p) => p.sharesToBuy > 0)
    .map((p) => ({
      ticker: p.ticker,
      targetPct: p.targetPct,
      sharesToBuy: p.sharesToBuy,
      cost: p.cost,
      commission: calculateCommission(p.cost, rule, p.ticker),
    }))

  return {
    commissionOptimizedBuys: buys,
    commissionOptimizedSpent: cash - remaining,
    commissionOptimizedCommission: buys.reduce((sum, b) => sum + b.commission, 0),
    commissionOptimizedLeftover: remaining,
  }
}

const emptyResult = (cash: number) => ({
  commissionOptimizedBuys: [] as Buy[],
  commissionOptimizedSpent: 0,
  commissionOptimizedCommission: 0,
  commissionOptimizedLeftover: cash,
})
