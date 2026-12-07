import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { ALLOWED_REDIRECT_URI } from '@/lib/oauth-consent'
import { consentSignIn, decideConsent } from './actions'

export const dynamic = 'force-dynamic'

const ID_RE = /^[A-Za-z0-9_-]{8,200}$/

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">{children}</div>
    </main>
  )
}

function Message({ title, text }: { title: string; text: string }) {
  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{text}</CardDescription>
        </CardHeader>
      </Card>
    </Shell>
  )
}

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const sp = await searchParams
  const id = typeof sp.authorization_id === 'string' ? sp.authorization_id : ''
  const err = typeof sp.error === 'string' ? sp.error : ''
  if (!ID_RE.test(id)) {
    return <Message title="Invalid request" text="This page is only opened by an app asking for access. Nothing to do here." />
  }

  const supabase = await createClient()
  const { data: userData } = await supabase.auth.getUser()

  if (!userData.user) {
    return (
      <Shell>
        <Card>
          <CardHeader>
            <CardTitle>Sign in to continue</CardTitle>
            <CardDescription>An app is asking for read-only access to your portfolio. Sign in first.</CardDescription>
          </CardHeader>
          <CardContent>
            <form action={consentSignIn} className="space-y-4">
              <input type="hidden" name="authorization_id" value={id} />
              <div className="space-y-2">
                <Label htmlFor="email">Email</Label>
                <Input id="email" name="email" type="email" required autoComplete="email" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input id="password" name="password" type="password" required autoComplete="current-password" />
              </div>
              {err === 'signin' && <p className="text-sm text-destructive">Wrong email or password.</p>}
              <Button type="submit" className="w-full">Sign in</Button>
            </form>
          </CardContent>
        </Card>
      </Shell>
    )
  }

  const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(id)
  if (error || !details) {
    return <Message title="Request expired" text="This authorization request is invalid or expired. Start again from the app." />
  }
  if (!('authorization_id' in details)) {
    // Already approved earlier for this client: continue back to the app.
    redirect(details.redirect_url)
  }

  const allowed = details.redirect_uri === ALLOWED_REDIRECT_URI

  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle>Allow access to your portfolio?</CardTitle>
          <CardDescription>Signed in as {userData.user.email}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1 text-sm">
            <p><span className="text-muted-foreground">App:</span> {details.client?.name || 'Unnamed app'}</p>
            <p className="break-all"><span className="text-muted-foreground">Returns to:</span> {details.redirect_uri}</p>
          </div>
          {allowed ? (
            <ul className="list-disc space-y-1 pl-5 text-sm">
              <li>Can read your holdings: tickers, names, units, target % and ON/OFF.</li>
              <li>Cannot change, add or delete anything. The database enforces this.</li>
              <li>You can remove access at any time by removing the connector.</li>
            </ul>
          ) : (
            <p className="text-sm text-destructive">
              Blocked: this app is not Claude&apos;s connector, so it cannot be approved. You can only deny it.
            </p>
          )}
          {err === 'blocked' && <p className="text-sm text-destructive">Blocked: unknown app.</p>}
          {err === 'failed' && <p className="text-sm text-destructive">Something went wrong. Try again from the app.</p>}
          <form action={decideConsent} className="flex gap-3">
            <input type="hidden" name="authorization_id" value={id} />
            {allowed && <Button type="submit" name="decision" value="approve" className="flex-1">Allow</Button>}
            <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1">Deny</Button>
          </form>
        </CardContent>
      </Card>
    </Shell>
  )
}
