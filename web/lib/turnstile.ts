// Server-side Cloudflare Turnstile (CAPTCHA) verification.
//
// SECURITY NOTE: if TURNSTILE_SECRET_KEY is not set, verification is SKIPPED so the
// public forms keep working before keys are provisioned. The other anti-abuse layers
// (per-IP / per-device / per-phone quotas) still apply. To ACTIVATE CAPTCHA, set
// TURNSTILE_SECRET_KEY (server) and NEXT_PUBLIC_TURNSTILE_SITE_KEY (client).

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'

export function turnstileConfigured(): boolean {
  return !!process.env.TURNSTILE_SECRET_KEY
}

export async function verifyTurnstile(
  token: string | undefined | null,
  ip?: string | null,
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY
  if (!secret) return true // not configured yet → skip (see note above)
  if (!token) return false

  try {
    const form = new URLSearchParams()
    form.set('secret', secret)
    form.set('response', token)
    if (ip) form.set('remoteip', ip)

    const res = await fetch(VERIFY_URL, { method: 'POST', body: form })
    const data = (await res.json()) as { success?: boolean }
    return data.success === true
  } catch {
    return false
  }
}
