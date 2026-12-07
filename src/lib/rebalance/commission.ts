import type { CommissionRule } from './types'

const isIsraeliSecurity = (ticker: string) => /^\d+$/.test(ticker)

/** Broker commission applies to Israeli (numeric) securities only. */
export function calculateCommission(amount: number, rule: CommissionRule, ticker: string): number {
  if (rule.percentage === 0 && rule.minimum === 0) return 0
  if (!isIsraeliSecurity(ticker)) return 0
  return Math.max(amount * (rule.percentage / 100), rule.minimum)
}

/** Amount above which the percentage fee exceeds the flat minimum. */
export function breakevenAmount(rule: CommissionRule): number {
  return rule.percentage > 0 ? rule.minimum / (rule.percentage / 100) : Infinity
}
