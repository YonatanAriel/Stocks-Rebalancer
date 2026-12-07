// TEMPORARY diagnostics - removed right after use.
import { NextRequest, NextResponse } from 'next/server'
import { getAssetPrice as oldGet } from './old'
export const dynamic = 'force-dynamic'
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
async function probe(url: string, init?: RequestInit) {
  try {
    const r = await fetch(url, { cache: 'no-store', ...init })
    const t = await r.text()
    const i = t.indexOf('YMlKec')
    return { status: r.status, len: t.length, head: t.slice(0, 160).replace(/\s+/g, ' '), hasTicker: t.includes('1185164'), canonical: /<link rel="canonical"[^>]*>/.exec(t)?.[0] ?? null, ymlkec: i >= 0 ? t.slice(i, i + 80) : null }
  } catch (e) { return { error: String(e).slice(0, 120) } }
}
async function cached(url: string, init: RequestInit) {
  try {
    const r = await fetch(url, init)
    const t = await r.text()
    const id = '1185164'
    const parts = t.split(`"${id}"`)
    const chunks = parts.slice(1).map((p) => /"([A-Z]{3})",\s*\[([\d.]+),/.exec(p.slice(0, 500))?.slice(1, 3) ?? null)
    const anchored = new RegExp(`\\["${id}","TLV"\\],"([^"]*)",\\d+,"([A-Z]{3})",\\[([\\d.]+),`).exec(t)?.slice(1) ?? null
    const ctx = [...t.matchAll(new RegExp(`.{60}"${id}".{160}`, 'g'))].slice(0, 4).map((m) => m[0])
    return { status: r.status, len: t.length, head: t.slice(0, 100), canonical: /<link rel="canonical"[^>]*>/.exec(t)?.[0] ?? null, chunks, anchored, ctx, ymlkec: /class="YMlKec fxKbKc">[^0-9]*([\d,.]+)/.exec(t)?.[1] ?? null, cur: /data-currency-code="([^"]+)"/.exec(t)?.[1] ?? null }
  } catch (e) { return { error: String(e).slice(0, 120) } }
}
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('k') !== 'dbg-7c1e92') return new NextResponse('no', { status: 404 })
  const id = '1185164'
  const key = process.env.SCRAPER_API_KEY
  const biz = `https://www.bizportal.co.il/tradedfund/quote/profile/${id}`
  const gf = `https://www.google.com/finance/quote/${id}:TLV`
  const sa = (u: string, extra = '') => `http://api.scraperapi.com?api_key=${key}&url=${encodeURIComponent(u)}${extra}`
  return NextResponse.json({
    hasKey: !!key, keyLen: key?.length ?? 0, vercelUrl: process.env.VERCEL_URL ?? null, appUrl: process.env.NEXT_PUBLIC_APP_URL ?? null,
    bizDirect: await probe(biz, { headers: { 'user-agent': UA, 'accept-language': 'he-IL,he;q=0.9' } }),
    bizScraper: key ? await probe(sa(biz, '&country_code=il')) : null,
    gfDirect: await probe(gf, { headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9' } }),
    gfScraper: key ? await probe(sa(gf)) : null,
    oldCachedGoogle: key ? await cached(sa(gf), { next: { revalidate: 60 } } as RequestInit) : null,
    oldCachedGoogleOtherEx: key ? await cached(sa(`https://www.google.com/finance/quote/${id}:NYSE`), { next: { revalidate: 60 } } as RequestInit) : null,
    oldCode: { '1185164': await oldGet('1185164'), '1183490': await oldGet('1183490') },
    selfAlias: await probe(`https://stocks-rebalancer.vercel.app/api/etf/${id}`),
  })
}
