import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient as createAnonClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import { withCors, handleCorsPreflight } from '@/lib/cors'

function createServiceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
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
    verification_token,
    preferred_date,
    preferred_time_slot,
    project_id,
    plot_id,
  } = body as {
    name?: string
    phone?: string
    verification_token?: string
    preferred_date?: string
    preferred_time_slot?: 'morning' | 'afternoon' | 'evening'
    project_id?: string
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

  // DB writes use service role client
  const supabase = createServiceClient()

  const { data: booking, error: dbError } = await supabase
    .from('site_visit_bookings')
    .insert({
      name,
      phone,
      preferred_date,
      preferred_time_slot,
      project_id: project_id ?? null,
      plot_id: plot_id ?? null,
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
