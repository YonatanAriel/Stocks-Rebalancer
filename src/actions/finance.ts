'use server'

import { createClient } from '@/utils/supabase/server'
import { activeManualPrice, resolveLivePrice } from '@/lib/pricing'
import { requireUser } from '@/lib/require-user'
import { assertNumber, assertTicker } from '@/lib/validation'

type ActionResult = { ok: boolean; error?: string }

export interface AssetPrice {
  price: number | null
  name: string | null
  isManual?: boolean
  /** True when no live source answered and this is the last price we saw. */
  stale?: boolean
  /** When the last live price was seen (only with stale). */
  asOf?: string | null
  error?: string
}

async function setManualFields(ticker: string, fields: { manual_price_override: number | null; manual_price_set_at: string | null }): Promise<ActionResult> {
  try {
    const { supabase } = await requireUser()
    const { error } = await supabase.from('assets').update(fields).eq('ticker', assertTicker(ticker))
    return error ? { ok: false, error: error.message } : { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export async function setManualPrice(securityId: string, price: number): Promise<ActionResult> {
  try {
    assertNumber(price, 'price', 0.000001, 1e9 - 1)
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
  return setManualFields(securityId, { manual_price_override: price, manual_price_set_at: new Date().toISOString() })
}

export async function clearManualPrice(securityId: string): Promise<ActionResult> {
  return setManualFields(securityId, { manual_price_override: null, manual_price_set_at: null })
}

interface StoredPrice {
  manual: AssetPrice | null
  name: string | null
  lastPrice: number | null
  lastPriceAt: string | null
}

// Re-save the remembered price at most this often, so refreshes don't write on every call.
const REMEMBER_EVERY_MS = 30 * 60_000

async function readStoredPrice(ticker: string): Promise<StoredPrice> {
  try {
    const supabase = await createClient()
    const { data: asset } = await supabase
      .from('assets')
      .select('manual_price_override, manual_price_set_at, name, last_price, last_price_at')
      .eq('ticker', ticker)
      .single()
    const price = activeManualPrice(asset)
    const name = asset?.name ?? null
    return {
      manual: price ? { price, name, isManual: true } : null,
      name,
      lastPrice: asset?.last_price ? Number(asset.last_price) : null,
      lastPriceAt: asset?.last_price_at ?? null,
    }
  } catch {
    return { manual: null, name: null, lastPrice: null, lastPriceAt: null }
  }
}

/** Remembers a good live price so it can be shown (labelled stale) if every source fails later. */
async function rememberPrice(ticker: string, price: number, stored: StoredPrice) {
  const age = stored.lastPriceAt ? Date.now() - new Date(stored.lastPriceAt).getTime() : Infinity
  if (stored.lastPrice === price && age < REMEMBER_EVERY_MS) return
  try {
    const { supabase } = await requireUser()
    await supabase
      .from('assets')
      .update({ last_price: price, last_price_at: new Date().toISOString() })
      .eq('ticker', ticker)
      .eq('kind', 'security')
  } catch {
    // Remembering is best effort; never fail a price lookup because of it.
  }
}

export async function getAssetPrice(ticker: string): Promise<AssetPrice> {
  try {
    // A public endpoint that triggers paid scraping: signed-in users only, with a per-user budget.
    await requireUser({ name: 'price', max: 120 })
    assertTicker(ticker)
    const stored = await readStoredPrice(ticker)
    if (stored.manual) return stored.manual

    const quote = await resolveLivePrice(ticker, stored.name)
    if (quote.price !== null) {
      await rememberPrice(ticker, quote.price, stored)
      return { price: quote.price, name: quote.name, isManual: false }
    }
    if (stored.lastPrice !== null) {
      return { price: stored.lastPrice, name: stored.name, isManual: false, stale: true, asOf: stored.lastPriceAt }
    }
    return { price: null, name: null, error: 'Price not found - use manual override', isManual: false }
  } catch (error) {
    return { price: null, name: null, error: error instanceof Error ? error.message : String(error), isManual: false }
  }
}
