import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseUnitValueIls } from '@/lib/pricing/bizportal'
import { candidateExchanges, isPageForQuote, parseQuotePage } from '@/lib/pricing/google-finance'
import { activeManualPrice } from '@/lib/pricing/manual'

// Regression: the old parser matched the first number-looking array anywhere on the page
// (e.g. the year 2026) instead of the quote, so IBIT showed a wildly wrong price.
const IBIT_PAGE = `<link rel="canonical" href="https://www.google.com/finance/quote/IBIT:NASDAQ">
  <div class="zz3gNc">iShares Bitcoin Trust ETF</div>
  [["IBIT:NASDAQ",2026,1],[[2026,12,7],[1,2]]] ... [["IBIT","NASDAQ"],"/g/11x",3,"USD",[48.21,0.3,0.6]]`

test('google: parses the anchored quote block, not unrelated numbers', () => {
  const quote = parseQuotePage(IBIT_PAGE, 'IBIT', 'NASDAQ')
  assert.deepEqual(quote, { price: 48.21, currency: 'USD', name: 'iShares Bitcoin Trust ETF' })
})

test('google: a generic page (wrong exchange) is rejected', () => {
  const generic = '<link rel="canonical" href="https://www.google.com/finance/">'
  assert.equal(isPageForQuote(generic, 'IBIT', 'NYSE'), false)
  assert.equal(isPageForQuote(IBIT_PAGE, 'IBIT', 'NASDAQ'), true)
})

test('google: tickers with regex characters are matched literally', () => {
  const page = '[["BRK.B","NYSE"],"x",1,"USD",[451.5,1,1]]'
  assert.equal(parseQuotePage(page, 'BRK.B', 'NYSE').price, 451.5)
  assert.equal(parseQuotePage(page, 'BRKXB', 'NYSE').price, null)
})

test('google: numeric Israeli ids try TLV first', () => {
  assert.equal(candidateExchanges('1185164')[0], 'TLV')
  assert.equal(candidateExchanges('NVDA')[0], 'NASDAQ')
})

test('bizportal: agorot text becomes ILS', () => {
  assert.equal(parseUnitValueIls('1,234.5'), 12.345)
  assert.equal(parseUnitValueIls('--'), null)
  assert.equal(parseUnitValueIls(null), null)
})

test('manual price only counts for 15 minutes', () => {
  const now = Date.parse('2026-12-07T12:00:00Z')
  const fresh = { manual_price_override: 10, manual_price_set_at: '2026-12-07T11:50:00Z' }
  const stale = { manual_price_override: 10, manual_price_set_at: '2026-12-07T11:40:00Z' }
  assert.equal(activeManualPrice(fresh, now), 10)
  assert.equal(activeManualPrice(stale, now), null)
  assert.equal(activeManualPrice({ manual_price_override: null, manual_price_set_at: null }, now), null)
  assert.equal(activeManualPrice(undefined, now), null)
})
