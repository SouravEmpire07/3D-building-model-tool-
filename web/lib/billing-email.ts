/**
 * Transactional billing emails via Resend (send.xploresft.com is a verified
 * Resend sending domain — MX/SPF/DKIM live in Vercel DNS). Server-only.
 *
 * Missing RESEND_API_KEY is a soft failure: lifecycle transitions must never
 * depend on email delivery, so send() logs and returns false instead of
 * throwing.
 */

const RESEND_ENDPOINT = 'https://api.resend.com/emails'

const FROM = process.env.BILLING_EMAIL_FROM ?? 'BookSFT <billing@send.xploresft.com>'
const REPLY_TO = process.env.BILLING_EMAIL_REPLY_TO ?? 'business@xploresft.com'

export async function sendBillingEmail(
  to: string,
  subject: string,
  bodyLines: string[],
): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  if (!key) {
    console.warn('[billing-email] RESEND_API_KEY not set — skipped:', subject, '→', to)
    return false
  }
  const text = [...bodyLines, '', '— BookSFT by XploreSFT'].join('\n')
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject, text }),
    })
    if (!res.ok) {
      console.error('[billing-email] Resend error', res.status, await res.text().catch(() => ''))
      return false
    }
    return true
  } catch (err) {
    console.error('[billing-email] network error', err)
    return false
  }
}
