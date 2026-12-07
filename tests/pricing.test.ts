import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseScanRow } from '@/lib/pricing/tradingview'
import { TASE_TRADINGVIEW_SYMBOLS } from '@/lib/pricing/tase-symbols'
import { fetchBizportalQuote, parseUnitValueIls } from '@/lib/pricing/bizportal'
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

// Regression: some Google responses for Israeli ids carry no canonical link; the old strict check rejected them.
test('google: a page without canonical is accepted when it holds the exact quote block', () => {
  const page = '<div class="zz3gNc">Invesco MSCI World</div>[["1185164","TLV"],"/g/1",3,"ILA",[50060,1,1]]'
  assert.equal(isPageForQuote(page, '1185164', 'TLV'), true)
  assert.equal(parseQuotePage(page, '1185164', 'TLV').price, 50060)
  assert.equal(isPageForQuote('<title>Google Finance</title>1185164', '1185164', 'TLV'), false)
})

// Regression: price lookups must not hit the paid scraper on every call.
test('bizportal: successes are cached, failures are retried', async () => {
  let calls = 0
  const ok = (async () => (calls++, { unitValueText: '50,060', name: 'Fund' })) as never
  const first = await fetchBizportalQuote('9000001', ok)
  const second = await fetchBizportalQuote('9000001', ok)
  assert.equal(first.price, 500.6)
  assert.deepEqual(second, first)
  assert.equal(calls, 1)

  let failures = 0
  const bad = (async () => { failures++; throw new Error('403') }) as never
  await fetchBizportalQuote('9000002', bad)
  await fetchBizportalQuote('9000002', bad)
  assert.equal(failures, 2)
})

// Regression: Israeli funds must be priceable without the paid scraper (its credits ran out and prices vanished).
test('tradingview: agorot become ILS and bad rows are rejected', () => {
  assert.deepEqual(parseScanRow({ d: ['Invesco MSCI World UCITS ETF', 49550, 'ILA'] }), { price: 495.5, name: 'Invesco MSCI World UCITS ETF' })
  assert.equal(parseScanRow({ d: ['x', 12.5, 'ILS'] }).price, 12.5)
  assert.equal(parseScanRow({ d: ['x', 0, 'ILA'] }).price, null)
  assert.equal(parseScanRow(undefined).price, null)
})

test('tradingview: the two active funds are mapped', () => {
  assert.equal(TASE_TRADINGVIEW_SYMBOLS['1185164'], 'TASE:IN.FF7')
  assert.equal(TASE_TRADINGVIEW_SYMBOLS['1183490'], 'TASE:IN.FF6')
})
