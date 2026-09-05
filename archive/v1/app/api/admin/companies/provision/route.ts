import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient as createSessionClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import { isValidCompanySlug } from '@/lib/tenant'
import { V1_SCHEMA } from '@/lib/supabase/schema'

// Platform-owner-only: create a tenant (company + subscription) and optionally
// provision its first admin account. The new admin sets their own password via
// the existing /admin/forgot-password flow (reset email → recovery OTP → new
// password) — so this never handles or exposes a password.
//
// Sales-led model: you provision after a company has bought, so new tenants are
// created 'active'. Change status later on the Companies page.
export async function POST(request: NextRequest) {
  // 1) Caller must be an active PLATFORM SUPER-ADMIN (admins.company_id = null).
  const sessionClient = await createSessionClient()
  const {
    data: { user },
  } = await sessionClient.auth.getUser()
  if (!user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { data: self } = await sessionClient
    .from('admins')
    .select('company_id, is_active')
    .eq('id', user.id)
    .maybeSingle()
  if (!self || !self.is_active || self.company_id !== null) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  // 2) Validate input.
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  const { name, slug, admin_email, admin_full_name } = body as {
    name?: string
    slug?: string
    admin_email?: string
    admin_full_name?: string
  }

  const cleanName = name?.trim()
  const cleanSlug = slug?.trim().toLowerCase()
  const cleanEmail = admin_email?.trim().toLowerCase() || null

  if (!cleanName || !cleanSlug || !isValidCompanySlug(cleanSlug)) {
    return NextResponse.json({ error: 'invalid_company' }, { status: 400 })
  }
  if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return NextResponse.json({ error: 'invalid_email' }, { status: 400 })
  }

  const admin = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
  )

  // 3) Create the company (slug uniqueness / reserved handled by DB constraints).
  const { data: company, error: companyErr } = await admin
    .from('companies')
    .insert({ name: cleanName, slug: cleanSlug })
    .select('id')
    .single()
  if (companyErr || !company) {
    const taken = companyErr?.message.includes('companies_slug') || companyErr?.code === '23505'
    return NextResponse.json(
      { error: taken ? 'slug_taken' : 'company_create_failed' },
      { status: taken ? 409 : 500 },
    )
  }

  // 4) Subscription row — new tenants start active (sales-led: provisioned after purchase).
  await admin.from('company_subscriptions').insert({
    company_id: company.id,
    status: 'active',
    plan: 'standard',
    ...(cleanEmail ? { billing_email: cleanEmail } : {}),
  })

  // 5) Optionally provision the first admin account for this company.
  let adminProvisioned = false
  if (cleanEmail) {
    // Create the auth user with a throwaway password + confirmed email; they set
    // their real password via /admin/forgot-password.
    const throwaway = `${crypto.randomUUID()}${crypto.randomUUID()}`
    const { data: created, error: userErr } = await admin.auth.admin.createUser({
      email: cleanEmail,
      password: throwaway,
      email_confirm: true,
    })

    if (userErr || !created?.user) {
      // Company is created; the admin can be added later. Surface a partial result.
      return NextResponse.json(
        {
          ok: true,
          company_id: company.id,
          admin_provisioned: false,
          warning: userErr?.message.includes('already')
            ? 'email_in_use'
            : 'admin_create_failed',
        },
        { status: 200 },
      )
    }

    const { error: adminRowErr } = await admin.from('admins').insert({
      id: created.user.id,
      email: cleanEmail,
      full_name: admin_full_name?.trim() || null,
      is_active: true,
      company_id: company.id,
    })
    adminProvisioned = !adminRowErr
  }

  return NextResponse.json({ ok: true, company_id: company.id, admin_provisioned: adminProvisioned })
}
