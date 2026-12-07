import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertNumber, assertTicker, isValidTicker, safeRedirectPath } from '@/lib/validation'

test('safeRedirectPath only allows same-site paths', () => {
  assert.equal(safeRedirectPath('/dashboard'), '/dashboard')
  assert.equal(safeRedirectPath('/oauth/consent?authorization_id=abc'), '/oauth/consent?authorization_id=abc')
  for (const bad of ['@evil.com', '.evil.com', '//evil.com', 'https://evil.com', '/\\evil.com', 'javascript:alert(1)', '/a\r\nb', '', null, undefined]) {
    assert.equal(safeRedirectPath(bad as string | null), '/dashboard', String(bad))
  }
})

test('ticker validation accepts real tickers and rejects injection-style input', () => {
  for (const ok of ['AAPL', 'BRK-B', 'ILS=X', '^GSPC', '1185164', 'VWRA.L']) assert.ok(isValidTicker(ok), ok)
  for (const bad of ['', 'A'.repeat(17), 'a/b', 'a b', '../etc', 'A?x=1', 'A#', 'a%2fb', "A';--", '<script>', 123, null]) {
    assert.ok(!isValidTicker(bad), String(bad))
  }
  assert.throws(() => assertTicker('a/b'))
})

test('assertNumber rejects NaN, Infinity, negatives and out-of-range values', () => {
  assert.equal(assertNumber(5, 'x', 0, 10), 5)
  for (const bad of [NaN, Infinity, -1, 11, '5' as unknown as number, null as unknown as number]) {
    assert.throws(() => assertNumber(bad, 'x', 0, 10))
  }
})
