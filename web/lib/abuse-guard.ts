import { createHmac } from 'crypto'
import { createClient } from '@supabase/supabase-js'
import type { NextRequest } from 'next/server'
import { verifyTurnstile } from './turnstile'
import { V1_SCHEMA } from '@/lib/supabase/schema'

// Refresh-proof, cookie-independent abuse protection for the public client-write
// forms (booking + callback). Combines:
//   1. Cloudflare Turnstile (when configured)
//   2. An atomic per-phone / per-IP / per-device-fingerprint quota in Postgres
//      (check_submission_quota) that also rejects one IP/device firing many
//      DIFFERENT numbers. State lives server-side keyed on IP+device+phone, so it
//      cannot be reset by clearing cookies / incognito / refreshing.

export type AbuseKind = 'booking' | 'callback' | 'saas'

export interface AbuseResult {
  ok: boolean
  status: number
  error?: string
}

// Client IP from Vercel/proxy headers (leftmost X-Forwarded-For entry).
function clientIp(request: NextRequest): string | null {
  const xff = request.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0]?.trim() || null
  return request.headers.get('x-real-ip')
}

// Store an HMAC of the IP, never the raw address (privacy).
function hashIp(ip: string | null): string | null {
  if (!ip) return null
  const secret = process.env.ABUSE_HASH_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'pdim'
  return createHmac('sha256', secret).update(ip).digest('hex')
}

export async function guardSubmission(opts: {
  request: NextRequest
  kind: AbuseKind
  phone: string
  deviceId?: string | null
  captchaToken?: string | null
}): Promise<AbuseResult> {
  const { request, kind, phone, deviceId, captchaToken } = opts
  const ip = clientIp(request)

  // 1) CAPTCHA (no-op until Turnstile keys are configured — see turnstile.ts)
  const captchaOk = await verifyTurnstile(captchaToken, ip)
  if (!captchaOk) {
    return { ok: false, status: 400, error: 'captcha_failed' }
  }

  // 2) Atomic quota + distinct-number spam check (service role bypasses RLS).
  //    Untyped client: check_submission_quota is not in the generated DB types.
  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
  )

  const { data, error } = await admin.rpc('check_submission_quota', {
    p_kind: kind,
    p_ip_hash: hashIp(ip),
    p_device_id: deviceId ? String(deviceId).slice(0, 128) : null,
    p_phone: phone,
  })

  if (error) {
    // Fail-open on infra error: never lose a legitimate lead, but log it.
    console.error('abuse-guard quota check failed:', error.message)
    return { ok: true, status: 200 }
  }

  const result = data as { allowed?: boolean; reason?: string } | null
  if (!result?.allowed) {
    return { ok: false, status: 429, error: 'rate_limited' }
  }
  return { ok: true, status: 200 }
}
