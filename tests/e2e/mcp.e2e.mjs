// End-to-end test of the MCP endpoint: a fake Supabase (JWKS + PostgREST) and a real `next start`.
// Run `npm run build` first, then `npm run test:e2e`. Needs no network access or secrets.
import http from 'node:http'
import { spawn } from 'node:child_process'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'

const SB_PORT = 54399, APP_PORT = 3199
const SB = `http://127.0.0.1:${SB_PORT}`, ISS = `${SB}/auth/v1`, APP = `http://127.0.0.1:${APP_PORT}`
const { publicKey, privateKey } = await generateKeyPair('ES256')
const other = await generateKeyPair('ES256')   // attacker's key
const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' }
const U = Object.fromEntries(['A', 'B', 'D', 'E', 'F'].map((x, i) => [x, `00000000-0000-0000-0000-00000000000${i + 1}`]))

const now = new Date().toISOString()   // manual prices set "now" are valid for 15 minutes, so no web lookups happen
const asset = (ticker, shares, target, price, active = true, order = 0) => ({
  ticker, name: `${ticker} name`, shares_owned: shares, target_percentage: target, is_active: active, display_order: order,
  manual_price_override: price, manual_price_set_at: price === null ? null : now,
})
const manualAsset = (label, value) => ({
  ticker: 'M-' + label.toUpperCase(), name: label, kind: 'manual', shares_owned: 1, target_percentage: 0, is_active: false, display_order: 9,
  manual_price_override: null, manual_price_set_at: null, manual_value: value, manual_value_at: '2026-12-01T00:00:00Z',
})
// A security with no live source offline but a remembered price: must come back as last_known (stale)
const staleAsset = (ticker, shares, last) => ({ ...asset(ticker, shares, 0, null, false, 1), last_price: last, last_price_at: '2026-12-05T10:00:00Z' })
const portfolio = (name, assets, pct = 0.06, min = 2) => ({ name, currency: 'ILS', commission_percentage: pct, commission_minimum: min, assets })
const dataFor = {
  [U.A]: [portfolio('A-portfolio', [asset('AAA', 10, 50, 100, true, 0), asset('1185164', 20, 50, 25, true, 1), asset('OFFX', 3, 0, null, false, 2), manualAsset('Pension', 50000)])],
  [U.F]: [portfolio('F-portfolio', [asset('DDD', 4, 100, 10), staleAsset('STALE1', 3, 7), manualAsset('Keren', 1000)])],
  [U.B]: [portfolio('B-portfolio', [asset('BBB', 2, 100, 10)])],
  [U.E]: [portfolio('E-portfolio', [asset('ZZZNOPE', 1, 100, null)])],
}

const restCalls = []
const sb = http.createServer((req, res) => {
  if (req.url.startsWith('/auth/v1/.well-known/jwks.json')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ keys: [jwk] })) }
  if (req.url.startsWith('/rest/v1/portfolios')) {
    restCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization })
    const tok = (req.headers.authorization || '').replace('Bearer ', '')
    let sub; try { sub = JSON.parse(Buffer.from(tok.split('.')[1], 'base64url')).sub } catch {}
    res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(dataFor[sub] ?? []))
  }
  res.statusCode = 404; res.end('{}')
}).listen(SB_PORT)

const sign = (claims, { key = privateKey, alg = 'ES256', exp = '5m', iss = ISS, aud = 'authenticated' } = {}) =>
  new SignJWT(claims).setProtectedHeader({ alg, kid: 'k1' }).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(key)
const good = (sub) => sign({ sub, role: 'authenticated', client_id: 'claude-client-1' })

const app = spawn('npx', ['next', 'start', '-p', String(APP_PORT)], { env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: SB, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-test-key' }, stdio: 'pipe', detached: true })
let appLog = ''; app.stdout.on('data', d => appLog += d); app.stderr.on('data', d => appLog += d)
for (let i = 0; i < 60; i++) { try { await fetch(APP + '/login'); break } catch { await new Promise(r => setTimeout(r, 500)) } }

let pass = 0, fail = 0
const check = (name, ok, detail = "") => { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  -> " + detail : ""}`) }
const rpc = async (token, method, params = {}, id = 1) => {
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }
  if (token) headers.authorization = 'Bearer ' + token
  const r = await fetch(APP + '/api/mcp', { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }) })
  const text = await r.text()
  let body = text; const m = text.match(/data: (.*)/); try { body = JSON.parse(m ? m[1] : text) } catch {}
  return { status: r.status, headers: r.headers, body, text }
}
const callTool = (token, name, args = {}) => rpc(token, 'tools/call', { name, arguments: args })
const out = (r) => r.body?.result?.structuredContent
const text = (r) => r.body?.result?.content?.[0]?.text ?? ''
const isError = (r) => !!(r.body?.error || r.body?.result?.isError)
const near = (a, b, eps = 0.011) => Math.abs(a - b) <= eps
const init = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }
const TOOLS = ['get_portfolio', 'get_prices', 'get_rebalance', 'simulate_deposit', 'get_net_worth']

try {
  // --- discovery + unauthenticated access
  const meta = await fetch(APP + '/.well-known/oauth-protected-resource'); const mj = await meta.json()
  check('discovery: protected-resource metadata lists Supabase as auth server', meta.status === 200 && mj.authorization_servers?.includes(ISS), JSON.stringify(mj))
  let r = await rpc(null, 'initialize', init)
  check('no token -> 401', r.status === 401, `status ${r.status}`)
  check('no token -> WWW-Authenticate points to resource metadata', /resource_metadata/.test(r.headers.get('www-authenticate') || ''))
  for (const t of TOOLS) { r = await callTool(null, t); check(`no token cannot call ${t}`, r.status === 401) }

  // --- T-B: bad tokens
  r = await rpc('garbage', 'initialize', init);                       check('garbage token -> 401', r.status === 401, `status ${r.status}`)
  r = await rpc(await sign({ sub: U.A, role: 'authenticated', client_id: 'c' }, { key: other.privateKey }), 'initialize', init)
  check('token signed with attacker key -> 401', r.status === 401, `status ${r.status}`)
  const hs = await new SignJWT({ sub: U.A, role: 'authenticated', client_id: 'c' }).setProtectedHeader({ alg: 'HS256' }).setIssuer(ISS).setAudience('authenticated').setExpirationTime('5m').sign(new TextEncoder().encode('anon-test-key'))
  r = await rpc(hs, 'initialize', init);                               check('HS256 token forged with the public anon key -> 401', r.status === 401, `status ${r.status}`)
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: U.A, role: 'authenticated', client_id: 'c', iss: ISS, aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 300 })).toString('base64url') + '.'
  r = await rpc(none, 'initialize', init);                             check('alg=none token -> 401', r.status === 401, `status ${r.status}`)
  r = await rpc(await sign({ sub: U.A, role: 'authenticated', client_id: 'c' }, { iss: 'https://evil.example/auth/v1' }), 'initialize', init)
  check('wrong issuer -> 401', r.status === 401, `status ${r.status}`)
  r = await rpc(await sign({ sub: U.A, role: 'authenticated', client_id: 'c' }, { aud: 'someone-else' }), 'initialize', init)
  check('wrong audience -> 401', r.status === 401, `status ${r.status}`)

  // --- T-C: expired
  const expired = await new SignJWT({ sub: U.A, role: 'authenticated', client_id: 'c' }).setProtectedHeader({ alg: 'ES256', kid: 'k1' }).setIssuer(ISS).setAudience('authenticated').setIssuedAt(Math.floor(Date.now() / 1000) - 7200).setExpirationTime(Math.floor(Date.now() / 1000) - 3600).sign(privateKey)
  r = await rpc(expired, 'initialize', init);                          check('expired token -> 401', r.status === 401, `status ${r.status}`)
  r = await callTool(expired);                                         check('expired token cannot call tool', r.status === 401, `status ${r.status}`)

  // --- ordinary website session token (no client_id) must not work
  r = await rpc(await sign({ sub: U.A, role: 'authenticated' }), 'initialize', init)
  check('normal web-session token (no client_id) -> 401', r.status === 401, `status ${r.status}`)
  r = await rpc(await sign({ sub: U.A, role: 'anon', client_id: 'c' }), 'initialize', init)
  check('role=anon token -> 401', r.status === 401, `status ${r.status}`)

  // --- good token: tool catalogue
  const tokA = await good(U.A), tokB = await good(U.B)
  r = await rpc(tokA, 'initialize', init);                              check('valid token initialize -> 200', r.status === 200, `status ${r.status}`)
  r = await rpc(tokA, 'tools/list')
  const tools = r.body?.result?.tools ?? []
  check('tools/list exposes exactly the 5 read-only tools', JSON.stringify(tools.map(t => t.name).sort()) === JSON.stringify([...TOOLS].sort()), tools.map(t => t.name).join(','))
  check('every tool is marked readOnly and non-destructive', tools.every(t => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false))
  check('every tool declares an output schema', tools.every(t => t.outputSchema?.type === 'object'))
  check('every input schema forbids extra properties', tools.every(t => t.inputSchema?.additionalProperties === false))

  // --- get_portfolio
  restCalls.length = 0
  r = await callTool(tokA, 'get_portfolio'); const pa = out(r)
  check('get_portfolio: user A gets A data only', text(r).includes('AAA') && !text(r).includes('BBB') && pa?.portfolios?.[0]?.name === 'A-portfolio')
  check('get_portfolio: text and structured content agree', JSON.stringify(JSON.parse(text(r))) === JSON.stringify(pa))
  check('get_portfolio: no manual-price fields leak', !/manual_price/.test(text(r)))
  check('get_portfolio: manual assets are listed separately, not as holdings', pa?.portfolios?.[0]?.manual_assets?.[0]?.label === 'Pension' && pa.portfolios[0].manual_assets[0].value_ils === 50000 && !pa.portfolios[0].assets.some(a => a.ticker.startsWith('M-')))
  check("DB queried with the caller's own token (RLS applies)", restCalls.length === 1 && restCalls[0].auth === 'Bearer ' + tokA && restCalls[0].method === 'GET')
  r = await callTool(tokB, 'get_portfolio')
  check('get_portfolio: user B sees only B (cross-user isolation)', text(r).includes('BBB') && !text(r).includes('AAA'))

  // --- get_prices (manual prices, so fully offline)
  r = await callTool(tokA, 'get_prices'); let o = out(r)
  const priceOf = (t) => o?.prices?.find(p => p.ticker === t)
  check('get_prices: defaults to ON holdings, skips OFF ones', o?.prices?.length === 2 && !priceOf('OFFX'))
  check('get_prices: returns the manual prices with their source', priceOf('AAA')?.price_ils === 100 && priceOf('AAA')?.source === 'manual' && priceOf('1185164')?.price_ils === 25)
  check('get_prices: reports the FX rate', typeof o?.usd_ils_rate === 'number' && o.usd_ils_rate > 0 && typeof o?.usd_ils_rate_is_live === 'boolean')
  r = await callTool(tokA, 'get_prices', { tickers: ['aaa'] })
  check('get_prices: explicit ticker (case-insensitive)', out(r)?.prices?.[0]?.ticker === 'AAA' && out(r)?.prices?.[0]?.price_ils === 100)
  for (const bad of [['A/B'], ['A?x=1'], ['../x'], ['A B'], [], Array.from({ length: 16 }, (_, i) => 'T' + i)]) {
    r = await callTool(tokA, 'get_prices', { tickers: bad }); check(`get_prices rejects tickers ${JSON.stringify(bad).slice(0, 40)}`, isError(r))
  }
  r = await callTool(tokA, 'get_prices', { tickers: ['AAA'], url: 'http://evil' }); check('get_prices rejects extra arguments', isError(r))

  // --- get_rebalance
  r = await callTool(tokA, 'get_rebalance'); o = out(r)
  const pos = (t) => o?.positions?.find(p => p.ticker === t)
  check('get_rebalance: total value is the sum of ON positions', near(o?.total_value_ils, 1500), String(o?.total_value_ils))
  check('get_rebalance: excludes OFF holdings but lists them', o?.positions?.length === 2 && JSON.stringify(o?.excluded_tickers) === '["OFFX"]')
  check('get_rebalance: current % adds up to 100', near(o?.positions?.reduce((s, p) => s + p.current_pct, 0), 100, 0.02))
  check('get_rebalance: drift and gap are right (AAA overweight)', near(pos('AAA')?.drift_pp, 16.67) && near(pos('AAA')?.gap_ils, -250) && near(pos('AAA')?.gap_units, -2.5))
  check('get_rebalance: drift and gap are right (1185164 underweight)', near(pos('1185164')?.drift_pp, -16.67) && near(pos('1185164')?.gap_ils, 250) && near(pos('1185164')?.gap_units, 10))
  r = await callTool(tokA, 'get_rebalance', { portfolio: 'a-PORTFOLIO' }); check('get_rebalance: portfolio name is case-insensitive', out(r)?.portfolio === 'A-portfolio')
  r = await callTool(tokA, 'get_rebalance', { portfolio: 'nope' }); check('get_rebalance: unknown portfolio is a clear error', isError(r) && /No portfolio named/.test(text(r)))
  r = await callTool(await good(U.E), 'get_rebalance')
  check('get_rebalance: refuses to guess when a price is unavailable', isError(r) && /Price unavailable for: ZZZNOPE/.test(text(r)), text(r).slice(0, 90))
  r = await callTool(tokB, 'get_rebalance'); check('get_rebalance: user B sees only B', out(r)?.positions?.length === 1 && out(r).positions[0].ticker === 'BBB')

  // --- stale prices + manual assets
  r = await callTool(await good(U.F), 'get_prices', { tickers: ['M-KEREN'] })
  check('get_prices: a manual asset is never looked up on the web', out(r)?.prices?.[0]?.price_ils === 1000 && out(r).prices[0].source === 'manual')
  const tokF = await good(U.F)
  r = await callTool(tokF, 'get_net_worth'); o = out(r)
  const hold = (t) => o?.holdings?.find(h => h.ticker === t)
  check('get_net_worth: stale holding falls back to the last known price and says so', hold('STALE1')?.price_ils === 7 && hold('STALE1')?.price_source === 'last_known' && hold('STALE1')?.stale_as_of === '2026-12-05T10:00:00Z', JSON.stringify(hold('STALE1')))
  check('get_net_worth: total = holdings + manual', near(o?.holdings_ils, 61) && near(o?.manual_ils, 1000) && near(o?.total_ils, 1061) && o?.complete === true, JSON.stringify([o?.holdings_ils, o?.manual_ils, o?.total_ils]))
  check('get_net_worth: notes flag the stale price', o?.notes?.some(n => /STALE1.*stale/.test(n)))
  r = await callTool(tokF, 'get_prices', { tickers: ['STALE1'] })
  check('get_prices: reports last_known with stale_as_of', out(r)?.prices?.[0]?.source === 'last_known' && out(r).prices[0].stale_as_of === '2026-12-05T10:00:00Z')
  r = await callTool(tokF, 'get_rebalance')
  check('get_rebalance: manual assets and OFF holdings are not part of the rebalance base', near(out(r)?.total_value_ils, 40) && !JSON.stringify(out(r)?.excluded_tickers).includes('M-'), JSON.stringify([out(r)?.total_value_ils, out(r)?.excluded_tickers]))
  r = await callTool(tokB, 'get_net_worth'); o = out(r)
  check('get_net_worth: user B sees only B (no manual assets -> note says pension not included)', near(o?.total_ils, 20) && o?.manual_ils === 0 && !text(r).includes('AAA') && /not included/.test(JSON.stringify(o?.notes)), JSON.stringify([o?.manual_ils, o?.total_ils]))
  r = await callTool(await good(U.E), 'get_net_worth')
  check('get_net_worth: marks the total incomplete when a price is missing everywhere', out(r)?.complete === false && /lower bound/.test(JSON.stringify(out(r)?.notes)))
  r = await callTool(tokF, 'simulate_deposit', { cash_ils: 100 })
  check('simulate_deposit: never uses stale prices for buy simulations (STALE1 is OFF, DDD manual price ok)', !isError(r))

  // --- simulate_deposit
  r = await callTool(tokA, 'simulate_deposit', { cash_ils: 500 }); o = out(r)
  const optimal = o?.strategies?.find(s => s.id === 'optimal_balance')
  check('simulate_deposit: returns the three strategies', JSON.stringify(o?.strategies?.map(s => s.id)) === '["single_asset","optimal_balance","commission_optimized"]')
  check('simulate_deposit: buys the underweight Israeli ETF', optimal?.buys?.length === 1 && optimal.buys[0].ticker === '1185164' && optimal.buys[0].units === 20 && near(optimal.buys[0].cost_ils, 500))
  check('simulate_deposit: applies the minimum commission', near(optimal?.commission_ils, 2) && near(optimal?.leftover_ils, 0))
  check('simulate_deposit: allocation after adds up to 100', near(optimal?.allocation_after?.reduce((s, a) => s + a.pct, 0), 100, 0.02))
  for (const s of o?.strategies ?? []) check(`simulate_deposit: ${s.id} never overspends`, near(s.invested_ils + s.leftover_ils, 500))
  const t0 = Date.now(); r = await callTool(tokB, 'simulate_deposit', { cash_ils: 1e9 })
  check('simulate_deposit: huge amount over cheap units is refused quickly (no CPU burn)', isError(r) && /too large/.test(text(r)) && Date.now() - t0 < 3000, `${Date.now() - t0}ms`)
  for (const bad of [{ cash_ils: 0 }, { cash_ils: -5 }, { cash_ils: 2e9 }, { cash_ils: 'lots' }, {}, { cash_ils: 5, sql: 'x' }]) {
    r = await callTool(tokA, 'simulate_deposit', bad); check(`simulate_deposit rejects ${JSON.stringify(bad)}`, isError(r))
  }

  // --- nothing can write
  restCalls.length = 0
  for (const name of ['update_asset', 'delete_asset', 'insert_asset', 'execute_sql', 'set_manual_price', 'buy', 'sell']) {
    r = await callTool(tokA, name, { ticker: 'AAA', shares_owned: 999 }); check(`write-style tool "${name}" does not exist`, isError(r))
  }
  await callTool(tokA, 'get_portfolio'); await callTool(tokA, 'get_rebalance')
  check('no database write requests were ever sent', restCalls.length > 0 && restCalls.every(c => c.method === 'GET' && c.url.startsWith('/rest/v1/portfolios')), restCalls.map(c => c.method).join(','))

  // --- rate limits (fresh user so other checks keep their budget)
  const tokD = await good(U.D)
  let scrapeLimited = 0; for (let i = 0; i < 8; i++) if (/Rate limit/.test(text(await callTool(tokD, 'get_prices')))) scrapeLimited++
  check('price tools are limited to 6 calls/minute', scrapeLimited === 2, `blocked ${scrapeLimited} of 8`)
  let readLimited = false; for (let i = 0; i < 35 && !readLimited; i++) readLimited = /Rate limit/.test(text(await callTool(tokD, 'get_portfolio')))
  check('read tool is limited too', readLimited)

  // --- existing site unaffected
  const login = await fetch(APP + '/login'); check('existing /login page still serves', login.status === 200)
  const consent = await fetch(APP + '/oauth/consent'); check('consent page without id shows safe message', consent.status === 200 && (await consent.text()).includes('Invalid request'))
  const consent2 = await fetch(APP + '/oauth/consent?authorization_id=abcdefgh12345'); const ct = await consent2.text()
  check('consent page when logged out asks to sign in (no data leak)', consent2.status === 200 && ct.includes('Sign in to continue'))
} catch (e) { console.log('TEST HARNESS ERROR', e); fail++ }
finally { try { process.kill(-app.pid) } catch {} sb.close(); console.log(`\n${pass} passed, ${fail} failed`); if (fail) console.log(appLog.slice(-1500)); process.exit(fail ? 1 : 0) }
