import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calculateRebalance, type RebalanceAsset } from '@/lib/rebalance'

const asset = (ticker: string, target: number, shares: number, price: number | null): RebalanceAsset => ({
  ticker,
  target_percentage: target,
  shares_owned: shares,
  price,
  currentValue: price === null ? null : shares * price,
})
const total = (assets: RebalanceAsset[]) => assets.reduce((s, a) => s + (a.currentValue ?? 0), 0)

test('returns null when there is no cash or no assets', () => {
  const assets = [asset('A', 100, 1, 10)]
  assert.equal(calculateRebalance(assets, 10, 0), null)
  assert.equal(calculateRebalance(assets, 10, -5), null)
  assert.equal(calculateRebalance([], 0, 100), null)
})

test('buys the under-weight position first', () => {
  const assets = [asset('A', 50, 10, 10), asset('B', 50, 1, 10)] // A=100, B=10
  const result = calculateRebalance(assets, total(assets), 90)!
  const bought = Object.fromEntries(result.optimalBuys.map((b) => [b.ticker, b.sharesToBuy]))
  assert.deepEqual(bought, { A: 0, B: 9 })
  assert.equal(result.singleBuy.ticker, 'B')
  assert.equal(result.optimalLeftover, 0)
})

test('targets that do not add up to 100 are rescaled', () => {
  const assets = [asset('A', 1, 5, 10), asset('B', 1, 5, 10)]
  const result = calculateRebalance(assets, total(assets), 100)!
  assert.equal(result.optimalBuys.find((b) => b.ticker === 'A')!.sharesToBuy, 5)
  assert.equal(result.optimalBuys.find((b) => b.ticker === 'B')!.sharesToBuy, 5)
})

test('commission applies to Israeli numeric securities only', () => {
  const assets = [asset('1185164', 50, 0, 100), asset('NVDA', 50, 0, 100)]
  const result = calculateRebalance(assets, 0, 1000, 0.06, 2)!
  const il = result.optimalBuys.find((b) => b.ticker === '1185164')!
  const us = result.optimalBuys.find((b) => b.ticker === 'NVDA')!
  assert.equal(il.commission, 2) // 0.06% of 500 is 0.30, so the minimum applies
  assert.equal(us.commission, 0)
})

test('invariants hold on random portfolios', () => {
  let seed = 7
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
  for (let i = 0; i < 500; i++) {
    const assets = Array.from({ length: 1 + Math.floor(rnd() * 6) }, (_, j) =>
      asset(rnd() < 0.5 ? String(1000000 + j) : `T${j}`, Math.floor(rnd() * 100), Math.floor(rnd() * 50), 1 + rnd() * 500)
    )
    const cash = Math.floor(rnd() * 50000) + 1
    const result = calculateRebalance(assets, total(assets), cash, 0.06, 2)
    if (!result) continue
    const price = (t: string) => assets.find((a) => a.ticker === t)!.price!
    for (const buys of [result.optimalBuys, result.commissionOptimizedBuys]) {
      for (const b of buys) {
        assert.ok(b.sharesToBuy >= 0 && Number.isInteger(b.sharesToBuy))
        assert.ok(Math.abs(b.cost - b.sharesToBuy * price(b.ticker)) < 1e-6)
      }
    }
    assert.ok(Math.abs(result.optimalSpent + result.optimalLeftover - cash) < 1e-6)
    assert.ok(Math.abs(result.commissionOptimizedSpent + result.commissionOptimizedLeftover - cash) < 1e-6)
    assert.ok(result.singleBuy.cost <= cash + 1e-9 && result.singleLeftover >= -1e-9)
  }
})

test('commission-optimized still buys when breakeven is not a multiple of the unit price', () => {
  // Breakeven = 2 / 0.06% = 3,333. 6 World units (2,973) never reach it, so it must round up to 7.
  const assets = [asset('1185164', 90, 163, 495.5), asset('1183490', 10, 37, 243.7)]
  const result = calculateRebalance(assets, total(assets), 5000, 0.06, 2)!
  assert.ok(result.commissionOptimizedBuys.length > 0)
  assert.ok(result.commissionOptimizedSpent > 0)
  assert.ok(result.commissionOptimizedSpent <= 5000)
  assert.ok(result.commissionOptimizedLeftover < 5000)
})

test('commission-optimized with a small deposit below breakeven still spends it', () => {
  const assets = [asset('1185164', 90, 163, 495.5), asset('1183490', 10, 37, 243.7)]
  const result = calculateRebalance(assets, total(assets), 1000, 0.06, 2)!
  assert.ok(result.commissionOptimizedBuys.length > 0)
  assert.ok(result.commissionOptimizedLeftover < 1000)
})

test('tiny unit prices cannot hang the engine (bounded work)', () => {
  const assets = [asset('1185164', 90, 10, 1e-9), asset('1183490', 10, 10, 1e-9)]
  const started = performance.now()
  const result = calculateRebalance(assets, total(assets), 1_000_000, 0.06, 2)
  assert.ok(result)
  assert.ok(performance.now() - started < 10_000, 'must finish quickly')
})

test('a large deposit into a 1-shekel fund is still computed exactly (not truncated)', () => {
  const assets = [asset('5139522', 100, 1000, 1)]
  const result = calculateRebalance(assets, total(assets), 500_000)!
  assert.equal(result.optimalBuys[0].sharesToBuy, 500_000)
  assert.equal(result.optimalLeftover, 0)
})
