import type { SupabaseClient } from '@supabase/supabase-js'

export interface StoredAsset {
  ticker: string
  name: string | null
  shares_owned: number
  target_percentage: number
  is_active: boolean
  display_order: number
  manual_price_override: number | null
  manual_price_set_at: string | null
  /** 'manual' = typed-in value (pension, keren hishtalmut...): never priced, never rebalanced. */
  kind: 'security' | 'manual'
  manual_value: number | null
  manual_value_at: string | null
  last_price: number | null
  last_price_at: string | null
}

export interface StoredPortfolio {
  name: string
  currency: string
  commission_percentage: number
  commission_minimum: number
  assets: StoredAsset[]
}

const MAX_PORTFOLIOS = 20
const COLUMNS = `name, currency, commission_percentage, commission_minimum,
  assets(ticker, name, shares_owned, target_percentage, is_active, display_order, manual_price_override, manual_price_set_at, kind, manual_value, manual_value_at, last_price, last_price_at)`

const byDisplayOrder = (a: StoredAsset, b: StoredAsset) => (a.display_order ?? 0) - (b.display_order ?? 0)

/** All of the caller's portfolios (row-level security does the scoping). Throws on database errors. */
export async function loadPortfolios(supabase: SupabaseClient): Promise<StoredPortfolio[]> {
  const { data, error } = await supabase
    .from('portfolios')
    .select(COLUMNS)
    .order('created_at', { ascending: true })
    .limit(MAX_PORTFOLIOS)
  if (error) throw new Error(error.message)
  return ((data ?? []) as StoredPortfolio[]).map((p) => ({
    ...p,
    assets: [...(p.assets ?? [])]
      .map((a) => ({
        ...a,
        kind: a.kind ?? 'security',
        manual_value: a.manual_value == null ? null : Number(a.manual_value),
        last_price: a.last_price == null ? null : Number(a.last_price),
      }))
      .sort(byDisplayOrder),
  }))
}

/** One portfolio by name (case-insensitive), or the first one when no name is given. */
export async function loadPortfolio(supabase: SupabaseClient, name?: string): Promise<StoredPortfolio | null> {
  const portfolios = await loadPortfolios(supabase)
  if (!name) return portfolios[0] ?? null
  return portfolios.find((p) => p.name.toLowerCase() === name.toLowerCase()) ?? null
}
