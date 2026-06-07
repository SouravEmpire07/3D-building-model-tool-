import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient as createAnonClient } from '@/lib/supabase/server'
import { pushLeadToCRM } from '@/lib/crm'
import type { Database } from '@/types/database'

function createServiceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export async function POST(request: NextRequest) {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 })
  }

  const { name, phone, verification_token, job_title, preferred_date, preferred_time_slot } =
    body as {
      name?: string
      phone?: string
      verification_token?: string
      job_title?: string
      preferred_date?: string
      preferred_time_slot?: 'morning' | 'afternoon' | 'evening'
    }

  if (!name || !phone || !verification_token) {
    return NextResponse.json({ success: false, error: 'invalid_request' }, { status: 400 })
  }

  // Validate the Supabase access token with anon client (minimal privilege)
  const anonClient = await createAnonClient()
  const {
    data: { user },
    error: authError,
  } = await anonClient.auth.getUser(verification_token)

  if (authError || !user) {
    return NextResponse.json({ success: false, error: 'invalid_token' }, { status: 401 })
  }

  // Phone in token must match phone in request
  if (user.phone !== phone) {
    return NextResponse.json({ success: false, error: 'phone_mismatch' }, { status: 401 })
  }

  // DB writes use service role client (RLS bypass for privileged insert)
  const supabase = createServiceClient()

  // Save to DB first — never block on CRM
  const { data: lead, error: dbError } = await supabase
    .from('callback_leads')
    .insert({
      name,
      phone,
      job_title: job_title ?? null,
      preferred_date: preferred_date ?? null,
      preferred_time_slot: preferred_time_slot ?? null,
      pushed_to_crm: false,
    })
    .select('id')
    .single()

  if (dbError || !lead) {
    return NextResponse.json({ success: false, error: 'db_error' }, { status: 500 })
  }

  // Fire-and-forget CRM push with 5s timeout (handled inside pushLeadToCRM)
  pushLeadToCRM({
    source: 'nava_website',
    type: 'callback_request',
    internal_id: lead.id,
    submitted_at: new Date().toISOString(),
    contact: { name, phone, job_title: job_title ?? null },
    preference: {
      date: preferred_date ?? null,
      time_slot: preferred_time_slot ?? null,
    },
  }).then(({ success }) => {
    if (success) {
      supabase
        .from('callback_leads')
        .update({ pushed_to_crm: true, pushed_at: new Date().toISOString() })
        .eq('id', lead.id)
        .then(() => {})
    }
  })

  return NextResponse.json({ success: true, id: lead.id })
}
