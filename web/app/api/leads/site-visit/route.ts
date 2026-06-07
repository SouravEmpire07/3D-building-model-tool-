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

  const {
    name,
    phone,
    verification_token,
    preferred_date,
    preferred_time_slot,
    project_id,
    phase_id,
    plot_id,
  } = body as {
    name?: string
    phone?: string
    verification_token?: string
    preferred_date?: string
    preferred_time_slot?: 'morning' | 'afternoon' | 'evening'
    project_id?: string
    phase_id?: string
    plot_id?: string
  }

  if (!name || !phone || !verification_token || !preferred_date || !preferred_time_slot) {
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

  // DB reads and writes use service role client
  const supabase = createServiceClient()

  // Resolve names for CRM payload (denormalized for CRM readability)
  let projectName: string | null = null
  let phaseName: string | null = null
  let plotIdentifier: string | null = null

  if (project_id) {
    const { data } = await supabase.from('projects').select('name').eq('id', project_id).single()
    projectName = data?.name ?? null
  }

  if (phase_id) {
    const { data } = await supabase.from('phases').select('name').eq('id', phase_id).single()
    phaseName = data?.name ?? null
  }

  if (plot_id) {
    const { data } = await supabase
      .from('plots')
      .select('plot_identifier')
      .eq('id', plot_id)
      .single()
    plotIdentifier = data?.plot_identifier ?? null
  }

  // Save to DB first — never block on CRM
  const { data: booking, error: dbError } = await supabase
    .from('site_visit_bookings')
    .insert({
      name,
      phone,
      preferred_date,
      preferred_time_slot,
      project_id: project_id ?? null,
      phase_id: phase_id ?? null,
      plot_id: plot_id ?? null,
      pushed_to_crm: false,
    })
    .select('id')
    .single()

  if (dbError || !booking) {
    return NextResponse.json({ success: false, error: 'db_error' }, { status: 500 })
  }

  // Fire-and-forget CRM push with 5s timeout (handled inside pushLeadToCRM)
  pushLeadToCRM({
    source: 'nava_website',
    type: 'site_visit',
    internal_id: booking.id,
    submitted_at: new Date().toISOString(),
    contact: { name, phone },
    preference: { date: preferred_date, time_slot: preferred_time_slot },
    property: {
      project_name: projectName,
      phase_name: phaseName,
      plot_identifier: plotIdentifier,
    },
  }).then(({ success }) => {
    if (success) {
      supabase
        .from('site_visit_bookings')
        .update({ pushed_to_crm: true, pushed_at: new Date().toISOString() })
        .eq('id', booking.id)
        .then(() => {})
    }
  })

  return NextResponse.json({ success: true, id: booking.id })
}
