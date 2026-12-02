import { randomInt } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { isValidCompanySlug } from '@/lib/tenant';
import { tenantUrls } from '@/lib/acting-company';
import { CONTRACT_PERIODS } from '@/types/db';
import type { ContractPeriod, Database, ProjectKind, ProjectLimitMode } from '@/types/db';

/**
 * Create a company (platform staff only) — the whole tenant in one call:
 * the company, its subscription (limits, expiry, grace, commercial terms) and
 * its owner, who is given a password here because THE APP SENDS NO EMAIL.
 * The password is returned exactly once, for the super admin to hand over,
 * and the owner must change it before reaching any admin page.
 *
 * Everything is gated on the CALLER's own member row; the browser is never
 * trusted to say who it is or which company it may make.
 *
 * The four writes are transactional in effect: there is no SQL transaction
 * across PostgREST + GoTrue, so every failure unwinds what came before it. A
 * half-made company (one with no subscription, or none its owner can sign into)
 * is worse than no company at all — it looks live and cannot be handed over.
 *
 * Body (see CreateCompany):
 *   { name, slug, ownerEmail, password?,
 *     projectLimitMode: 'total' | 'per_type',
 *     maxProjects: number | null, maxProjectsByKind: Record<ProjectKind, number>,
 *     maxMembers: number | null, expiresAt: 'YYYY-MM-DD' | null,
 *     suspendGraceDays: number,
 *     contractAmount, contractPeriod, perProjectAmount, currency, notes }
 * Returns { id, slug, name, tenantUrl, adminUrl, tenantHost, adminHost,
 *           ownerEmail, password }.
 */
export const runtime = 'nodejs';

/** Mirrors the companies_slug_format CHECK, which caps a slug at 40 chars. */
const SLUG_MAX = 40;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;

const KINDS: ProjectKind[] = ['plotted', 'apartment', 'villa', 'mixed', 'managed_office'];

/** GoTrue hashes with bcrypt, which silently truncates past 72 bytes. */
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 72;

/**
 * No 0/O and no 1/l/I: a human reads this aloud or pastes it into a chat, and
 * a password that cannot be transcribed is a support ticket on day one.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

/** 16 random chars from a 56-glyph alphabet (~93 bits), grouped so it can be read out. */
function generatePassword(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g += 1) {
    let out = '';
    for (let i = 0; i < 4; i += 1) out += ALPHABET[randomInt(ALPHABET.length)];
    groups.push(out);
  }
  return groups.join('-');
}

function serviceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
type Admin = ReturnType<typeof serviceClient>;

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/** null (unset) stays null; anything not a whole number in range is rejected. */
function optionalInt(value: unknown, max: number): number | null | 'bad' {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > max) return 'bad';
  return n;
}

function optionalAmount(value: unknown): number | null | 'bad' {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).trim());
  if (!Number.isFinite(n) || n < 0 || n > 1e10) return 'bad';
  return Math.round(n * 100) / 100;
}

/** Unwind, newest write first, so a failure leaves nothing behind. */
async function rollback(admin: Admin, companyId: string, authUserId?: string | null) {
  if (authUserId) {
    try { await admin.auth.admin.deleteUser(authUserId); } catch { /* best effort */ }
  }
  await admin.from('members').delete().eq('company_id', companyId);
  await admin.from('company_subscriptions').delete().eq('company_id', companyId);
  await admin.from('companies').delete().eq('id', companyId);
}

export async function POST(req: NextRequest) {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return bad('Not signed in.', 401);

  const { data: me } = await caller
    .from('members').select('company_id,is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password || me.company_id !== null) {
    return bad('Only platform staff can create companies.', 403);
  }

  const body = await req.json().catch(() => ({}));

  // ── identity ──────────────────────────────────────────────────────────────
  const name = String(body.name ?? '').trim();
  const slug = String(body.slug ?? '').trim().toLowerCase();
  if (name.length < 2 || name.length > 80) return bad('Enter the company name.');
  if (slug.length > SLUG_MAX || !isValidCompanySlug(slug)) {
    return bad(
      'The slug must be lowercase letters, digits and hyphens (up to 40 characters), '
      + 'and not a reserved word such as admin, www or api.',
    );
  }

  // ── owner ─────────────────────────────────────────────────────────────────
  const ownerEmail = String(body.ownerEmail ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(ownerEmail)) return bad('Enter a valid owner email address.');

  const given = typeof body.password === 'string' ? body.password.trim() : '';
  if (given && (given.length < PASSWORD_MIN || Buffer.byteLength(given) > PASSWORD_MAX)) {
    return bad(`The password must be ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`);
  }
  const password = given || generatePassword();

  // ── limits ────────────────────────────────────────────────────────────────
  const mode: ProjectLimitMode = body.projectLimitMode === 'per_type' ? 'per_type' : 'total';

  const maxProjects = optionalInt(body.maxProjects, 10000);
  if (maxProjects === 'bad') return bad('The project limit must be a whole number.');

  const byKind: Partial<Record<ProjectKind, number>> = {};
  if (mode === 'per_type') {
    const raw = (body.maxProjectsByKind ?? {}) as Record<string, unknown>;
    for (const kind of KINDS) {
      const n = optionalInt(raw[kind], 10000);
      if (n === 'bad') return bad(`The ${kind} limit must be a whole number.`);
      // A missing key reads as zero, which is the point: per-type mode grants
      // only the kinds that were actually sold.
      if (n !== null) byKind[kind] = n;
    }
    if (Object.keys(byKind).length === 0) {
      return bad('Set at least one per-type limit, or use a single total instead.');
    }
  }

  const maxMembers = optionalInt(body.maxMembers, 10000);
  if (maxMembers === 'bad') return bad('The member limit must be a whole number.');

  const graceRaw = optionalInt(body.suspendGraceDays, 3650);
  if (graceRaw === 'bad') return bad('The suspension period must be a whole number of days.');
  const suspendGraceDays = graceRaw ?? 14;

  let expiresAt: string | null = null;
  const expiryDate = String(body.expiresAt ?? '').trim();
  if (expiryDate) {
    if (!DATE_RE.test(expiryDate)) return bad('Enter the expiry as a date.');
    // Stored at the END of the chosen day, so a company lives through its
    // expiry date rather than dying at midnight on the morning of it.
    const at = new Date(`${expiryDate}T23:59:59.999Z`);
    if (Number.isNaN(at.getTime())) return bad('Enter the expiry as a date.');
    expiresAt = at.toISOString();
  }

  // ── commercial ────────────────────────────────────────────────────────────
  const contractAmount = optionalAmount(body.contractAmount);
  if (contractAmount === 'bad') return bad('The contract amount must be a number.');
  const perProjectAmount = optionalAmount(body.perProjectAmount);
  if (perProjectAmount === 'bad') return bad('The per-project amount must be a number.');

  const periodRaw = String(body.contractPeriod ?? '').trim();
  if (periodRaw && !(CONTRACT_PERIODS as string[]).includes(periodRaw)) {
    return bad('Choose a billing period.');
  }
  const contractPeriod = (periodRaw || null) as ContractPeriod | null;
  if (contractAmount !== null && !contractPeriod) {
    return bad('Choose how often the contract amount is charged.');
  }

  const currency = (String(body.currency ?? 'INR').trim().toUpperCase() || 'INR');
  if (!CURRENCY_RE.test(currency)) return bad('The currency must be a 3-letter code.');

  const notes = String(body.notes ?? '').trim() || null;

  const admin = serviceClient();

  // An email that already belongs to a member is refused BEFORE anything is
  // written, so the common mistake never costs a rollback.
  const { data: taken } = await admin
    .from('members').select('id').eq('email', ownerEmail).limit(1);
  if (taken?.length) {
    return bad(`${ownerEmail} already belongs to another account.`, 409);
  }

  // ── 1. company ────────────────────────────────────────────────────────────
  const { data: company, error: companyErr } = await admin
    .from('companies')
    .insert({ slug, name })
    .select('id,slug,name')
    .single();
  if (companyErr || !company) {
    const clash = companyErr?.code === '23505';
    return bad(
      clash
        ? `The address ${slug} is already taken by another company.`
        : (companyErr?.message ?? 'Could not create the company.'),
      clash ? 409 : 500,
    );
  }

  // ── 2. subscription ───────────────────────────────────────────────────────
  const { error: subErr } = await admin.from('company_subscriptions').insert({
    company_id: company.id,
    status: 'active',
    project_limit_mode: mode,
    max_projects: mode === 'total' ? maxProjects : null,
    max_projects_by_kind: mode === 'per_type' ? byKind : {},
    max_members: maxMembers,
    expires_at: expiresAt,
    suspend_grace_days: suspendGraceDays,
    contract_amount: contractAmount,
    contract_period: contractPeriod,
    per_project_amount: perProjectAmount,
    currency,
    notes,
  });
  if (subErr) {
    // A missing row reads as "active" to the public gate, but a company whose
    // limits and expiry are unknown is not one we want to exist.
    await rollback(admin, company.id);
    return bad(subErr.message, 500);
  }

  // ── 3. owner auth user ────────────────────────────────────────────────────
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password,
    email_confirm: true, // there is no SMTP, so nothing can be confirmed by mail
  });
  if (authErr || !created?.user) {
    await rollback(admin, company.id);
    const exists =
      authErr?.code === 'email_exists' || /already|exists|registered/i.test(authErr?.message ?? '');
    return bad(
      exists
        ? `${ownerEmail} is already registered. Use a different address.`
        : (authErr?.message ?? 'Could not create the owner account.'),
      exists ? 409 : 500,
    );
  }

  // ── 4. member row ─────────────────────────────────────────────────────────
  const { error: memberErr } = await admin.from('members').insert({
    id: created.user.id,
    company_id: company.id,
    email: ownerEmail,
    is_owner: true,
    is_active: true,
    must_change_password: true,
  });
  if (memberErr) {
    await rollback(admin, company.id, created.user.id);
    return bad(memberErr.message, 500);
  }

  const urls = tenantUrls(company.slug, req.headers.get('host'));
  // The password appears here and nowhere else — never in a log, never in a
  // later GET. If this response is lost, the super admin resets it from Manage.
  return NextResponse.json({
    id: company.id,
    slug: company.slug,
    name: company.name,
    tenantHost: urls.tenantHost,
    tenantUrl: urls.tenantUrl,
    adminHost: urls.adminHost,
    adminUrl: urls.adminUrl,
    ownerEmail,
    password,
  });
}
