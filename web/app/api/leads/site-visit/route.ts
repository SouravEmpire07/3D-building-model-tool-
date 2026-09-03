import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { withCors, handleCorsPreflight } from '@/lib/cors'
import { guardSubmission } from '@/lib/abuse-guard'
import { companyIdFromRequestHost } from '@/lib/tenant-server'
import { V1_SCHEMA } from '@/lib/supabase/schema'

const TIME_SLOTS = ['morning', 'afternoon', 'evening'] as const
type TimeSlot = (typeof TIME_SLOTS)[number]

function createServiceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
  )
}

// Normalise any phone input (E.164, spaces, +91 prefix) to the bare 10-digit number.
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

  const {
    name,
    phone,
    preferred_date,
    preferred_time_slot,
    project_id,
    plot_id,
    device_id,
    captcha_token,
  } = body as {
    name?: string
    phone?: string
    preferred_date?: string
    preferred_time_slot?: string
    project_id?: string
    plot_id?: string
    device_id?: string
    captcha_token?: string
  }

  const cleanName = name?.trim()
  const cleanPhone = phone ? normalisePhone(phone) : ''

  // Strict server-side validation (no client trust). OTP removed — booking is open
  // but rate-limited; the time slot is validated against the enum.
  if (
    !cleanName ||
    !/^\d{10}$/.test(cleanPhone) ||
    !preferred_date ||
    !preferred_time_slot ||
    !TIME_SLOTS.includes(preferred_time_slot as TimeSlot)
  ) {
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 })
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(preferred_date)) {
    return NextResponse.json({ success: false, error: 'invalid_date' }, { status: 400 })
  }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (new Date(preferred_date + 'T00:00:00') < today) {
    return NextResponse.json({ success: false, error: 'date_in_past' }, { status: 400 })
  }

  // Anti-abuse: CAPTCHA (when configured) + per-phone/IP/device quota. Refresh-proof.
  const guard = await guardSubmission({
    request,
    kind: 'booking',
    phone: cleanPhone,
    deviceId: device_id,
    captchaToken: captcha_token,
  })
  if (!guard.ok) {
    return NextResponse.json({ success: false, error: guard.error }, { status: guard.status })
  }

  // DB writes use the service-role client (anon can no longer insert directly).
  const supabase = createServiceClient()

  // Company attribution: the booked project is authoritative; otherwise fall
  // back to the tenant site (request host) the form was submitted from.
  let companyId: string | null = null
  if (project_id) {
    const { data: proj } = await supabase
      .from('projects')
      .select('company_id')
      .eq('id', project_id)
      .maybeSingle()
    companyId = proj?.company_id ?? null
  }
  if (!companyId) companyId = await companyIdFromRequestHost(request)

  const { data: booking, error: dbError } = await supabase
    .from('site_visit_bookings')
    .insert({
      name: cleanName,
      phone: cleanPhone,
      preferred_date,
      preferred_time_slot: preferred_time_slot as TimeSlot,
      project_id: project_id ?? null,
      plot_id: plot_id ?? null,
      company_id: companyId,
    })
    .select('id')
    .single()

  if (dbError || !booking) {
    return NextResponse.json({ success: false, error: 'db_error' }, { status: 500 })
  }

  return NextResponse.json({ success: true, id: booking.id })
}

export const POST = withCors(handlePOST)
export const OPTIONS = handleCorsPreflight
