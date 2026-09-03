import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { sendBillingEmail } from '@/lib/billing-email'
import { V1_SCHEMA } from '@/lib/supabase/schema'

/**
 * Daily subscription lifecycle (Vercel Cron — see vercel.json):
 *   active/trialing past their end  → past_due   (7-day grace, site stays live)
 *   past_due beyond the grace       → suspended  (public site dark, admin locked)
 *   suspended beyond the 90d buffer → deletion_due flag (wipe stays MANUAL —
 *                                     the super-admin confirms it on the
 *                                     Companies page; this job never deletes)
 *
 * Also sends the warning emails (renewal-due-soon, overdue, suspended,
 * deletion-scheduled). subscription_notices makes every email idempotent, so
 * re-running the job never re-sends. Email failure never blocks a transition.
 */

const GRACE_DAYS = 7
const BUFFER_DAYS = 90

function serviceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { autoRefreshToken: false, persistSession: false } },
  )
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret) {
    if (request.headers.get('authorization') !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
    }
  } else if (process.env.NODE_ENV === 'production') {
    // Refuse to run unauthenticated in prod — set CRON_SECRET in Vercel env.
    return NextResponse.json({ error: 'cron_secret_not_configured' }, { status: 500 })
  }

  const db = serviceClient()

  const { data: transitions, error: rpcErr } = await db.rpc('run_subscription_lifecycle', {
    grace_days: GRACE_DAYS,
    buffer_days: BUFFER_DAYS,
  })
  if (rpcErr) {
    return NextResponse.json({ error: 'lifecycle_failed', detail: rpcErr.message }, { status: 500 })
  }

  // Everything below is notification-only; collect context for emails.
  const { data: subs } = await db
    .from('company_subscriptions')
    .select('company_id, status, billing_email, current_period_end, trial_ends_at, suspended_at, deletion_due_at, companies(name, slug)')
  const byCompany = new Map((subs ?? []).map((s) => [s.company_id, s]))

  // De-duplicate via subscription_notices: insert-first, send only for rows
  // that were actually inserted (ignoreDuplicates drops already-sent keys).
  async function claimNotice(companyId: string, key: string): Promise<boolean> {
    const { data } = await db
      .from('subscription_notices')
      .upsert(
        { company_id: companyId, notice_key: key },
        { onConflict: 'company_id,notice_key', ignoreDuplicates: true },
      )
      .select('notice_key')
    return (data ?? []).length > 0
  }

  const sent: string[] = []
  async function notify(companyId: string, key: string, subject: string, lines: string[]) {
    const sub = byCompany.get(companyId)
    if (!sub?.billing_email) return
    if (!(await claimNotice(companyId, key))) return
    if (await sendBillingEmail(sub.billing_email, subject, lines)) sent.push(`${key}:${companyId}`)
  }

  // 1) Emails for today's transitions.
  for (const t of transitions ?? []) {
    const sub = byCompany.get(t.company_id)
    const name = sub?.companies?.name ?? 'your company'
    const day = new Date().toISOString().slice(0, 10)
    if (t.action === 'past_due') {
      await notify(t.company_id, `past_due-${day}`, 'BookSFT — payment overdue', [
        `Hi, the subscription for ${name} has expired.`,
        `Your public site stays live for ${GRACE_DAYS} more days while you renew.`,
        `After that it will be paused automatically. Reply to this email to renew.`,
      ])
    } else if (t.action === 'suspended') {
      await notify(t.company_id, `suspended-${day}`, 'BookSFT — your site has been paused', [
        `Hi, the subscription for ${name} is unpaid, so the public site is now paused`,
        `and admin access is locked. All your projects, plots and leads are safe.`,
        `Renew any time and everything comes back exactly as it was.`,
      ])
    } else if (t.action === 'deletion_due') {
      await notify(t.company_id, `deletion_due-${day}`, 'BookSFT — account data scheduled for deletion', [
        `Hi, the subscription for ${name} has been unpaid for ${BUFFER_DAYS} days.`,
        `Your account data (projects, site plans, documents, leads) is now scheduled`,
        `for permanent deletion. Renew now to keep it — reply to this email.`,
      ])
    }
  }

  // 2) Renewal-due-soon warning: active subs expiring within the next 7 days.
  //    Keyed by the period-end date so each billing period warns exactly once.
  const soon = Date.now() + 7 * 24 * 60 * 60 * 1000
  for (const sub of subs ?? []) {
    if (sub.status !== 'active' || !sub.current_period_end) continue
    const end = new Date(sub.current_period_end).getTime()
    if (end < Date.now() || end > soon) continue
    const endDay = sub.current_period_end.slice(0, 10)
    await notify(sub.company_id, `renewal-${endDay}`, 'BookSFT — renewal due soon', [
      `Hi, the subscription for ${sub.companies?.name ?? 'your company'} is due for renewal on ${endDay}.`,
      `Renew before then to keep your site live without interruption.`,
      `Reply to this email to arrange payment.`,
    ])
  }

  // 3) One digest to the platform owner when anything moved.
  const ownerEmail = process.env.BILLING_EMAIL_REPLY_TO ?? 'business@xploresft.com'
  if ((transitions ?? []).length > 0) {
    const lines = (transitions ?? []).map((t) => {
      const sub = byCompany.get(t.company_id)
      return `${sub?.companies?.slug ?? t.company_id}: ${t.action}`
    })
    await sendBillingEmail(ownerEmail, 'BookSFT lifecycle — transitions today', lines)
  }

  return NextResponse.json({
    ok: true,
    transitions: transitions ?? [],
    emails_sent: sent.length,
  })
}
