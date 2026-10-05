import { createHmac } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/types/db';

/** Leads from the BookSFT marketing site. Service role; no anon insert policy. */
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? '').trim();
  const companyName = String(body.company_name ?? body.companyName ?? '').trim();
  const phone = String(body.phone ?? '').trim();
  const city = body.city ? String(body.city).trim() : null;
  // Optional, but it is what lets a lead be converted into a company without a
  // second conversation: provisioning an owner account needs an email address.
  const emailRaw = body.email ? String(body.email).trim().toLowerCase() : '';
  const email = emailRaw || null;

  if (name.length < 2) return NextResponse.json({ error: 'Please enter your name.' }, { status: 400 });
  if (!/^[\d+][\d\s-]{7,17}$/.test(phone)) {
    return NextResponse.json({ error: 'Please enter a valid phone number.' }, { status: 400 });
  }
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }

  const db = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown';
  const hash = createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY ?? 'dev')
    .update(ip).digest('hex').slice(0, 40);

  const since = new Date(Date.now() - 60 * 60_000).toISOString();
  const { count } = await db.from('submission_events')
    .select('id', { count: 'exact', head: true })
    .eq('ip_hash', hash).gte('created_at', since);
  if ((count ?? 0) >= 6) {
    return NextResponse.json({ error: 'Too many submissions. Try again later.' }, { status: 429 });
  }

  const { error } = await db.from('saas_leads').insert({
    name, company_name: companyName || null, email, phone, city, status: 'new',
  });
  if (error) return NextResponse.json({ error: 'Could not save that.' }, { status: 500 });

  await db.from('submission_events').insert({ kind: 'saas_lead', ip_hash: hash, phone });
  return NextResponse.json({ ok: true });
}
