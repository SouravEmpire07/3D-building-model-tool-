import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { withCors, handleCorsPreflight } from '@/lib/cors'
import { guardSubmission } from '@/lib/abuse-guard'
import { companyIdFromRequestHost } from '@/lib/tenant-server'
import { V1_SCHEMA } from '@/lib/supabase/schema'

function createServiceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
  )
}

// Normalise any phone input (E.164, spaces, +91 prefix) down to the bare
// 10-digit local number so leads de-dupe consistently across the site.
function normalisePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '')
  return digits.length > 10 ? digits.slice(-10) : digits
}

async function handlePOST(request: NextRequest) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 })
  }

  const { name, phone, job_title, device_id, captcha_token } = body as {
    name?: string
    phone?: string
    job_title?: string
    device_id?: string
    captcha_token?: string
  }

  const cleanName = name?.trim()
  const cleanPhone = phone ? normalisePhone(phone) : ''
  const cleanJobTitle = job_title?.trim() || null

  if (!cleanName || !/^\d{10}$/.test(cleanPhone)) {
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 })
  }

  // Anti-abuse: CAPTCHA (when configured) + per-phone/IP/device quota. Refresh-proof.
  const guard = await guardSubmission({
    request,
    kind: 'callback',
    phone: cleanPhone,
    deviceId: device_id,
    captchaToken: captcha_token,
  })
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }

  // ── PDIM DB (source of truth) — must succeed ──────────────────────────────────
  const supabase = createServiceClient()

  // Which company's site this lead came from (tenant = request host).
  const companyId = await companyIdFromRequestHost(request)

  const { data: lead, error: dbError } = await supabase
    .from('callback_leads')
    .insert({
      name: cleanName,
      phone: cleanPhone,
      job_title: cleanJobTitle,
      company_id: companyId,
    })
    .select('id')
    .single()

  if (dbError || !lead) {
    return NextResponse.json({ success: false, error: 'db_error' }, { status: 500 })
  }

  // ── Xbot CRM (leads + lead_engagements) — best-effort, never blocks the lead ──
  if (process.env.XBOT_SUPABASE_URL && process.env.XBOT_SUPABASE_SERVICE_ROLE_KEY) {
    try {
      const xbot = createClient(
        process.env.XBOT_SUPABASE_URL,
        process.env.XBOT_SUPABASE_SERVICE_ROLE_KEY,
        { auth: { autoRefreshToken: false, persistSession: false } },
      )

      // Upsert lead by phone
      const { data: existing } = await xbot
        .from('leads')
        .select('id')
        .eq('phone', cleanPhone)
        .maybeSingle()

      let xbotLeadId: string | null = null

      if (existing) {
        await xbot
          .from('leads')
          .update({
            ...(cleanJobTitle ? { job_title: cleanJobTitle } : {}),
            last_interaction_at: new Date().toISOString(),
          })
          .eq('id', existing.id)
        xbotLeadId = existing.id
      } else {
        const { data: inserted } = await xbot
          .from('leads')
          .insert({
            name: cleanName,
            phone: cleanPhone,
            job_title: cleanJobTitle,
            status: 'IN_PROGRESS',
          })
          .select('id')
          .single()
        xbotLeadId = inserted?.id ?? null
      }

      // Record the callback request as an engagement note
      if (xbotLeadId) {
        await xbot.from('lead_engagements').insert({
          lead_id: xbotLeadId,
          engagement_type: 'new_lead',
          outcome: 'neutral',
          notes: 'Requested callback',
        })
      }
    } catch (e) {
      console.error('Callback xbot sync failed:', e)
    }
  }

  return NextResponse.json({ success: true, id: lead.id })
}

export const POST = withCors(handlePOST)
export const OPTIONS = handleCorsPreflight
