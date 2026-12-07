'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'

import { ALLOWED_REDIRECT_URI } from '@/lib/oauth-consent'

const ID_RE = /^[A-Za-z0-9_-]{8,200}$/

function consentUrl(id: string, extra = '') {
  return `/oauth/consent?authorization_id=${encodeURIComponent(id)}${extra}`
}

export async function consentSignIn(formData: FormData) {
  const id = String(formData.get('authorization_id') ?? '')
  if (!ID_RE.test(id)) redirect('/oauth/consent')
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('password') ?? ''),
  })
  if (error) redirect(consentUrl(id, '&error=signin'))
  redirect(consentUrl(id))
}

export async function decideConsent(formData: FormData) {
  const id = String(formData.get('authorization_id') ?? '')
  const decision = String(formData.get('decision') ?? '')
  if (!ID_RE.test(id)) redirect('/oauth/consent')

  const supabase = await createClient()
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) redirect(consentUrl(id))

  if (decision === 'approve') {
    // Re-check on the server right before approving: never approve an unknown client.
    const { data: details, error: detailsError } = await supabase.auth.oauth.getAuthorizationDetails(id)
    if (detailsError || !details || !('authorization_id' in details) || details.redirect_uri !== ALLOWED_REDIRECT_URI) {
      redirect(consentUrl(id, '&error=blocked'))
    }
    const { data, error } = await supabase.auth.oauth.approveAuthorization(id)
    if (error || !data?.redirect_url) redirect(consentUrl(id, '&error=failed'))
    redirect(data.redirect_url)
  }

  const { data, error } = await supabase.auth.oauth.denyAuthorization(id)
  if (error || !data?.redirect_url) redirect('/dashboard')
  redirect(data.redirect_url)
}
