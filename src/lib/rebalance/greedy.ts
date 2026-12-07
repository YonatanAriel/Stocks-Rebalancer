import type { Purchase } from './types'

interface Budget {
  cash: number
  totalValue: number
}

/**
 * Units are bought one at a time, so a tiny unit price (1e-9) with real cash would loop for ages and freeze the
 * tab. 2M steps covers any realistic deposit (e.g. a million shekels into a 1-shekel fund) and bounds the rest.
 */
export const MAX_FILL_STEPS = 2_000_000

const buyOne = (purchase: Purchase) => {
  purchase.sharesToBuy += 1
  purchase.cost += purchase.price
}

/** Phase 1: repeatedly buy one unit of the position furthest below its target value. */
export function fillByDeficit(purchases: Purchase[], { cash, totalValue }: Budget): number {
  let remaining = cash
  for (let step = 0; step < MAX_FILL_STEPS; step++) {
    let pick: Purchase | null = null
    let maxDeficit = -Infinity
    for (const p of purchases) {
      if (p.price <= 0 || p.price > remaining) continue
      const deficit = (totalValue + cash) * (p.normalizedTargetPct / 100) - (p.currentValue + p.cost)
      if (deficit > maxDeficit && deficit >= p.price) {
        maxDeficit = deficit
        pick = p
      }
    }
    if (!pick) return remaining
    buyOne(pick)
    remaining -= pick.price
  }
  return remaining
}

/**
 * Phase 2: spend what is left, each time buying the unit that leaves its position
 * closest to target. `fundedOnly` skips positions that have not been bought yet.
 */
export function fillByDeviation(
  purchases: Purchase[],
  { cash, totalValue }: Budget,
  remainingCash: number,
  fundedOnly = false
): number {
  let remaining = remainingCash
  for (let step = 0; step < MAX_FILL_STEPS; step++) {
    let pick: Purchase | null = null
    let smallest = Infinity
    for (const p of purchases) {
      if (p.price <= 0 || p.price > remaining) continue
      if (fundedOnly && p.cost === 0) continue
      const newTotal = totalValue + (cash - remaining + p.price)
      const newPct = newTotal > 0 ? ((p.currentValue + p.cost + p.price) / newTotal) * 100 : 0
      const deviation = Math.abs(newPct - p.normalizedTargetPct)
      if (deviation < smallest) {
        smallest = deviation
        pick = p
      }
    }
    if (!pick) return remaining
    buyOne(pick)
    remaining -= pick.price
  }
  return remaining
}
