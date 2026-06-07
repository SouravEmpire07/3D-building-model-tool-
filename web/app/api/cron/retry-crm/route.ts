import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { pushLeadToCRM } from '@/lib/crm'
import type { Database } from '@/types/database'

function createServiceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
}

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get('Authorization')

  if (!authHeader || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const supabase = createServiceClient()

  // 2-minute buffer prevents racing the original submission attempt
  const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString()

  const [{ data: callbacks }, { data: visits }] = await Promise.all([
    supabase
      .from('callback_leads')
      .select('*')
      .eq('pushed_to_crm', false)
      .lt('created_at', twoMinutesAgo),
    supabase
      .from('site_visit_bookings')
      .select('*')
      .eq('pushed_to_crm', false)
      .lt('created_at', twoMinutesAgo),
  ])

  let callbackRetried = 0
  let callbackSucceeded = 0
  let visitRetried = 0
  let visitSucceeded = 0

  for (const lead of callbacks ?? []) {
    callbackRetried++
    const { success } = await pushLeadToCRM({
      source: 'nava_website',
      type: 'callback_request',
      internal_id: lead.id,
      submitted_at: lead.created_at ?? new Date().toISOString(),
      contact: { name: lead.name, phone: lead.phone, job_title: lead.job_title },
      preference: {
        date: lead.preferred_date as string | null,
        time_slot: lead.preferred_time_slot,
      },
    })
    if (success) {
      callbackSucceeded++
      await supabase
        .from('callback_leads')
        .update({ pushed_to_crm: true, pushed_at: new Date().toISOString() })
        .eq('id', lead.id)
    }
  }

  for (const booking of visits ?? []) {
    visitRetried++

    let projectName: string | null = null
    let phaseName: string | null = null
    let plotIdentifier: string | null = null

    if (booking.project_id) {
      const { data } = await supabase
        .from('projects')
        .select('name')
        .eq('id', booking.project_id)
        .single()
      projectName = data?.name ?? null
    }
    if (booking.phase_id) {
      const { data } = await supabase
        .from('phases')
        .select('name')
        .eq('id', booking.phase_id)
        .single()
      phaseName = data?.name ?? null
    }
    if (booking.plot_id) {
      const { data } = await supabase
        .from('plots')
        .select('plot_identifier')
        .eq('id', booking.plot_id)
        .single()
      plotIdentifier = data?.plot_identifier ?? null
    }

    const { success } = await pushLeadToCRM({
      source: 'nava_website',
      type: 'site_visit',
      internal_id: booking.id,
      submitted_at: booking.created_at ?? new Date().toISOString(),
      contact: { name: booking.name, phone: booking.phone },
      preference: {
        date: booking.preferred_date,
        time_slot: booking.preferred_time_slot,
      },
      property: { project_name: projectName, phase_name: phaseName, plot_identifier: plotIdentifier },
    })

    if (success) {
      visitSucceeded++
      await supabase
        .from('site_visit_bookings')
        .update({ pushed_to_crm: true, pushed_at: new Date().toISOString() })
        .eq('id', booking.id)
    }
  }

  return NextResponse.json({
    callback_retried: callbackRetried,
    callback_succeeded: callbackSucceeded,
    visit_retried: visitRetried,
    visit_succeeded: visitSucceeded,
  })
}
