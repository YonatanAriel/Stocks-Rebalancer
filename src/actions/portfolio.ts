'use server'

import { createClient } from '@/utils/supabase/server'
import { revalidatePath } from 'next/cache'
import { randomUUID } from 'node:crypto'
import { assertName, assertNumber, assertTicker } from '@/lib/validation'

export async function createPortfolio(name: string, currency: string = 'ILS', commissionPercentage: number = 0, commissionMinimum: number = 0) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) throw new Error('Unauthorized')
  if (!assertName(name, 100)) throw new Error('Invalid name.')
  if (typeof currency !== 'string' || currency.length < 1 || currency.length > 8) throw new Error('Invalid currency.')
  assertNumber(commissionPercentage, 'commission percentage', 0, 100)
  assertNumber(commissionMinimum, 'commission minimum', 0, 999_999)

  const { data, error } = await supabase
    .from('portfolios')
    .insert([{ 
      name, 
      currency, 
      user_id: user.id,
      commission_percentage: commissionPercentage,
      commission_minimum: commissionMinimum
    }])
    .select()
    .single()

  if (error) throw new Error(error.message)
  
  revalidatePath('/dashboard')
  return data
}

export async function updatePortfolio(portfolioId: string, updates: { name?: string, currency?: string }) {
  const supabase = await createClient()
  if (updates.name !== undefined && !assertName(updates.name, 100)) throw new Error('Invalid name.')
  if (updates.currency !== undefined && (typeof updates.currency !== 'string' || updates.currency.length < 1 || updates.currency.length > 8)) throw new Error('Invalid currency.')
  
  const { data, error } = await supabase
    .from('portfolios')
    .update(updates)
    .eq('id', portfolioId)
    .select()
    .single()

  if (error) throw new Error(error.message)
  
  revalidatePath('/dashboard')
  return data
}

export async function getPortfolios() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('portfolios')
    .select('*, assets(*)')
    .order('display_order', { foreignTable: 'assets', ascending: true })
  
  if (error) throw new Error(error.message)
  return data
}

export async function addAsset(portfolioId: string, ticker: string, targetPercentage: number, sharesOwned: number, name?: string) {
  const supabase = await createClient()
  assertTicker(ticker)
  assertName(name)
  assertNumber(targetPercentage, 'target percentage', 0, 100)
  assertNumber(sharesOwned, 'shares', 0, 1e12)

  const { data, error } = await supabase
    .from('assets')
    .insert([{
      portfolio_id: portfolioId,
      ticker,
      name,
      target_percentage: targetPercentage,
      shares_owned: sharesOwned
    }])
    .select()
    .single()

  if (error) throw new Error(error.message)
  
  revalidatePath('/dashboard')
  return data
}

export async function updateAsset(assetId: string, updates: { 
  target_percentage?: number, 
  shares_owned?: number,
  name?: string,
  manual_price_override?: number | null,
  manual_price_set_at?: string | null,
  is_active?: boolean
}) {
  const supabase = await createClient()
  if (updates.target_percentage !== undefined) assertNumber(updates.target_percentage, 'target percentage', 0, 100)
  if (updates.shares_owned !== undefined) assertNumber(updates.shares_owned, 'shares', 0, 1e12)
  if (updates.name !== undefined) assertName(updates.name)
  if (updates.manual_price_override != null) assertNumber(updates.manual_price_override, 'price', 0.000001, 1e9 - 1)
  
  const { data, error } = await supabase
    .from('assets')
    .update(updates)
    .eq('id', assetId)
    .select()
    .single()

  if (error) throw new Error(error.message)
  
  revalidatePath('/dashboard')
  return data
}

export async function toggleAssetActive(assetId: string, isActive: boolean) {
  const supabase = await createClient()
  
  const { data, error } = await supabase
    .from('assets')
    .update({ is_active: isActive })
    .eq('id', assetId)
    .select()
    .single()

  if (error) throw new Error(error.message)
  
  revalidatePath('/dashboard')
  return data
}

export async function deleteAsset(assetId: string) {
  const supabase = await createClient()
  
  const { error } = await supabase
    .from('assets')
    .delete()
    .eq('id', assetId)

  if (error) throw new Error(error.message)
  
  revalidatePath('/dashboard')
}

export async function reorderAssets(assetIds: string[]) {
  const supabase = await createClient()
  if (!Array.isArray(assetIds) || assetIds.length > 200) throw new Error('Invalid asset list.')
  
  const updates = assetIds.map((id, index) => ({
    id,
    display_order: index
  }))
  
  const results = await Promise.all(
    updates.map(({ id, display_order }) =>
      supabase
        .from('assets')
        .update({ display_order })
        .eq('id', id)
    )
  )
  
  for (const result of results) {
    if (result.error) throw new Error(result.error.message)
  }
  
  revalidatePath('/dashboard')
}

export async function updateCommissionSettings(portfolioId: string, commissionPercentage: number, commissionMinimum: number) {
  const supabase = await createClient()
  assertNumber(commissionPercentage, 'commission percentage', 0, 100)
  assertNumber(commissionMinimum, 'commission minimum', 0, 999_999)
  
  const { data, error } = await supabase
    .from('portfolios')
    .update({ 
      commission_percentage: commissionPercentage,
      commission_minimum: commissionMinimum
    })
    .eq('id', portfolioId)
    .select()
    .single()

  if (error) throw new Error(error.message)
  
  revalidatePath('/dashboard')
  return data
}


/** Manual assets (pension, keren hishtalmut...): a typed-in value. Never priced, never ON, no rebalancing target. */
export async function addManualAsset(portfolioId: string, label: string, valueIls: number) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Unauthorized')
  const cleanLabel = assertName(label, 80)
  if (!cleanLabel || !cleanLabel.trim()) throw new Error('Invalid label.')
  assertNumber(valueIls, 'value', 0, 1e11)

  const { data, error } = await supabase
    .from('assets')
    .insert([{
      portfolio_id: portfolioId,
      ticker: `M-${randomUUID().replace(/-/g, '').slice(0, 10)}`,
      name: cleanLabel.trim(),
      kind: 'manual',
      shares_owned: 1,
      target_percentage: 0,
      is_active: false,
      manual_value: valueIls,
      manual_value_at: new Date().toISOString(),
    }])
    .select()
    .single()

  if (error) throw new Error(error.message)
  revalidatePath('/dashboard')
  return data
}

export async function updateManualAsset(assetId: string, updates: { label?: string; valueIls?: number }) {
  const supabase = await createClient()
  const fields: Record<string, unknown> = {}
  if (updates.label !== undefined) {
    const label = assertName(updates.label, 80)
    if (!label || !label.trim()) throw new Error('Invalid label.')
    fields.name = label.trim()
  }
  if (updates.valueIls !== undefined) {
    fields.manual_value = assertNumber(updates.valueIls, 'value', 0, 1e11)
    fields.manual_value_at = new Date().toISOString()
  }
  if (Object.keys(fields).length === 0) throw new Error('Nothing to update.')

  const { data, error } = await supabase
    .from('assets')
    .update(fields)
    .eq('id', assetId)
    .eq('kind', 'manual')
    .select()
    .single()

  if (error) throw new Error(error.message)
  revalidatePath('/dashboard')
  return data
}
