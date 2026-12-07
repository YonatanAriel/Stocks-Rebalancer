import assert from 'node:assert/strict'
import { test } from 'node:test'
import { tickerSchema } from '@/lib/mcp/schemas'
import { rateLimited } from '@/lib/mcp/rate-limit'

test('tickerSchema accepts normal tickers and Israeli ids', () => {
  for (const ok of ['NVDA', 'brk.b', '1185164', 'BF-B']) assert.equal(tickerSchema.safeParse(ok).success, true, ok)
})

test('tickerSchema rejects anything that could alter a URL or query', () => {
  for (const bad of ['', 'A/B', 'A?x=1', 'A B', '../etc', 'A:NYSE', 'A#b', 'A%2F', 'x'.repeat(16), '.AAA']) {
    assert.equal(tickerSchema.safeParse(bad).success, false, bad)
  }
})

test('rate limiter blocks after the budget and is per key', () => {
  for (let i = 0; i < 3; i++) assert.equal(rateLimited('u1', 3), false)
  assert.equal(rateLimited('u1', 3), true)
  assert.equal(rateLimited('u2', 3), false)
})
