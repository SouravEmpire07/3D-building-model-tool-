import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/acting-company';
import { PURGE_BUCKETS } from '@/lib/storage';
import {
  CONTRACT_PERIODS, SUBSCRIPTION_STATUSES,
  type CompanySubscription, type ContractPeriod, type Database,
  type ProjectKind, type ProjectLimitMode, type SubscriptionStatus,
} from '@/types/db';

/**
 * One company: PATCH edits its record, DELETE destroys it.
 *
 * Both are platform-staff only, and both establish that from the CALLER's own
 * member row (`company_id IS NULL`) — never from anything the browser sends.
 */
export const runtime = 'nodejs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
const KINDS: ProjectKind[] = ['plotted', 'apartment', 'villa', 'mixed', 'managed_office'];

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

/** Present-but-empty means "unlimited"; anything not a whole number in range is rejected. */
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

/**
 * Edit a company record: identity, limits, expiry, lifecycle status and the
 * commercial terms. Only the keys PRESENT in the body change, so the status
 * switch can send `{ status }` alone without disturbing anyone's limits.
 *
 * The slug is NOT editable at any price — it is the subdomain, it is in every
 * link the client has ever been given, and renaming it silently dark-sites
 * them. Sending one is an error rather than a no-op so a caller finds out.
 *
 * Body (all optional):
 *   { name, status: 'active'|'suspended'|'deleted',
 *     projectLimitMode: 'total'|'per_type',
 *     maxProjects: number|null, maxProjectsByKind: Record<ProjectKind, number>,
 *     maxMembers: number|null, expiresAt: 'YYYY-MM-DD'|null,
 *     suspendGraceDays: number, contractAmount, contractPeriod,
 *     perProjectAmount, currency, notes }
 * Returns { ok, company, subscription }.
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return bad('Malformed request.');

  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return bad('Not signed in.', 401);

  const { data: me } = await caller
    .from('members').select('company_id,is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password || me.company_id !== null) {
    return bad('Only platform staff can change a company.', 403);
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const has = (key: string) => Object.prototype.hasOwnProperty.call(body, key);

  const admin = serviceClient();
  const { data: company } = await admin
    .from('companies').select('id,slug,name').eq('id', id).maybeSingle();
  if (!company) return bad('That company no longer exists.', 404);

  if (has('slug') && String(body.slug ?? '').trim().toLowerCase() !== company.slug) {
    return bad('The address is permanent — it is the subdomain and cannot be changed.', 409);
  }

  // ── identity ──────────────────────────────────────────────────────────────
  if (has('name')) {
    const name = String(body.name ?? '').trim();
    if (name.length < 2 || name.length > 80) return bad('Enter the company name.');
    if (name !== company.name) {
      const { error } = await admin.from('companies').update({ name }).eq('id', company.id);
      if (error) return bad(error.message, 500);
      company.name = name;
    }
  }

  // ── the subscription: existing row, or the defaults a new one starts from ──
  const { data: existingRow } = await admin
    .from('company_subscriptions').select('*').eq('company_id', company.id).maybeSingle();
  const existing = existingRow as CompanySubscription | null;

  const patch: Partial<CompanySubscription> = {};
  const now = new Date().toISOString();

  if (has('status')) {
    const status = String(body.status ?? '') as SubscriptionStatus;
    if (!(SUBSCRIPTION_STATUSES as string[]).includes(status)) return bad('Unknown status.');
    patch.status = status;
    // suspended_at / deleted_at are WHEN each stage began: they move on the
    // transition only, so the grace clock never restarts on an unrelated save.
    if (status === 'active') {
      patch.suspended_at = null;
      patch.deleted_at = null;
    } else if (status === 'suspended') {
      patch.suspended_at = existing?.status === 'suspended' ? (existing.suspended_at ?? now) : now;
      patch.deleted_at = null;
    } else {
      patch.suspended_at = existing?.suspended_at ?? now;
      patch.deleted_at = existing?.status === 'deleted' ? (existing.deleted_at ?? now) : now;
    }
  }

  const mode: ProjectLimitMode = has('projectLimitMode')
    ? (body.projectLimitMode === 'per_type' ? 'per_type' : 'total')
    : (existing?.project_limit_mode ?? 'total');
  if (has('projectLimitMode')) patch.project_limit_mode = mode;

  if (has('maxProjects')) {
    const n = optionalInt(body.maxProjects, 10000);
    if (n === 'bad') return bad('The project limit must be a whole number.');
    patch.max_projects = n;
  }

  if (has('maxProjectsByKind')) {
    const raw = (body.maxProjectsByKind ?? {}) as Record<string, unknown>;
    const byKind: Partial<Record<ProjectKind, number>> = {};
    for (const kind of KINDS) {
      const n = optionalInt(raw[kind], 10000);
      if (n === 'bad') return bad(`The ${kind} limit must be a whole number.`);
      // A missing key reads as zero — per-type mode grants only what was sold.
      if (n !== null) byKind[kind] = n;
    }
    patch.max_projects_by_kind = byKind;
  }

  // The two modes must not both look authoritative: whichever one is not in
  // force is cleared, so nothing downstream has to guess which to read.
  if (has('projectLimitMode')) {
    if (mode === 'total') patch.max_projects_by_kind = {};
    else patch.max_projects = null;
  }
  // Only when this request actually touches the limits: a status change must
  // never be refused because a row that already exists is shaped badly.
  if (mode === 'per_type' && (has('projectLimitMode') || has('maxProjectsByKind'))) {
    const byKind = patch.max_projects_by_kind ?? existing?.max_projects_by_kind ?? {};
    if (Object.keys(byKind).length === 0) {
      return bad('Set at least one per-type limit, or use a single total instead.');
    }
  }

  if (has('maxMembers')) {
    const n = optionalInt(body.maxMembers, 10000);
    if (n === 'bad') return bad('The member limit must be a whole number.');
    patch.max_members = n;
  }

  if (has('suspendGraceDays')) {
    const n = optionalInt(body.suspendGraceDays, 3650);
    if (n === 'bad') return bad('The suspension period must be a whole number of days.');
    patch.suspend_grace_days = n ?? 14;
  }

  if (has('expiresAt')) {
    const raw = String(body.expiresAt ?? '').trim();
    if (!raw) patch.expires_at = null;
    else {
      if (!DATE_RE.test(raw)) return bad('Enter the expiry as a date.');
      // End of the chosen day, matching the create route: a company lives
      // through its expiry date rather than dying on the morning of it.
      const at = new Date(`${raw}T23:59:59.999Z`);
      if (Number.isNaN(at.getTime())) return bad('Enter the expiry as a date.');
      patch.expires_at = at.toISOString();
    }
  }

  // ── commercial ────────────────────────────────────────────────────────────
  if (has('contractAmount')) {
    const n = optionalAmount(body.contractAmount);
    if (n === 'bad') return bad('The contract amount must be a number.');
    patch.contract_amount = n;
  }
  if (has('perProjectAmount')) {
    const n = optionalAmount(body.perProjectAmount);
    if (n === 'bad') return bad('The per-project amount must be a number.');
    patch.per_project_amount = n;
  }
  if (has('contractPeriod')) {
    const raw = String(body.contractPeriod ?? '').trim();
    if (raw && !(CONTRACT_PERIODS as string[]).includes(raw)) return bad('Choose a billing period.');
    patch.contract_period = (raw || null) as ContractPeriod | null;
  }
  if (has('currency')) {
    const code = String(body.currency ?? 'INR').trim().toUpperCase() || 'INR';
    if (!CURRENCY_RE.test(code)) return bad('The currency must be a 3-letter code.');
    patch.currency = code;
  }
  if (has('notes')) patch.notes = String(body.notes ?? '').trim() || null;

  // An amount with no period is a number nobody can invoice against.
  const finalAmount = patch.contract_amount ?? existing?.contract_amount ?? null;
  const finalPeriod = patch.contract_period ?? existing?.contract_period ?? null;
  if (finalAmount !== null && !finalPeriod) {
    return bad('Choose how often the contract amount is charged.');
  }

  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ ok: true, company, subscription: existing });
  }

  patch.updated_at = now;

  let saved: CompanySubscription | null = null;
  if (existing) {
    const { data, error } = await admin
      .from('company_subscriptions').update(patch).eq('company_id', company.id).select('*').single();
    if (error) return bad(error.message, 500);
    saved = data as CompanySubscription;
  } else {
    // No row yet — the public gate reads that as active, so fill in the rest of
    // the defaults rather than leaving a half-described company behind.
    const { data, error } = await admin.from('company_subscriptions').insert({
      company_id: company.id,
      status: 'active',
      project_limit_mode: 'total',
      max_projects_by_kind: {},
      suspend_grace_days: 14,
      currency: 'INR',
      ...patch,
    }).select('*').single();
    if (error) return bad(error.message, 500);
    saved = data as CompanySubscription;
  }

  return NextResponse.json({ ok: true, company, subscription: saved });
}

/**
 * Delete a company, everything under it, and its files.
 *
 * Platform staff only, checked against the CALLER's own member row — never a
 * claim in the body. The row delete cascades to projects, buildings, floors,
 * units, shapes, charges, documents, enquiries, landmarks, members and the
 * subscription, so this route only has to handle the two things the database
 * cannot reach:
 *
 *   1. Storage. Objects are namespaced `{companyId}/…` in every bucket and do
 *      NOT cascade with the row. They are removed FIRST: if that fails we stop
 *      before deleting anything, because once the row is gone the operator has
 *      no listing left to work from.
 *   2. Auth users. `members.id` references auth.users, so the member row goes
 *      but the sign-in would survive. Every member of this company loses theirs
 *      (staff are never touched — they have no company_id).
 *
 * Body: { slug } — must match the company's own slug, so a mistyped id cannot
 * delete the wrong tenant even if the UI is bypassed.
 */

function serviceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
type Admin = ReturnType<typeof serviceClient>;

const PAGE = 100;
const MAX_DEPTH = 6;

/** Every object key under a prefix, walking folders (storage list is one level). */
async function listUnder(
  admin: Admin, bucket: string, prefix: string, depth = 0,
): Promise<string[]> {
  if (depth > MAX_DEPTH) return [];
  const found: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, {
      limit: PAGE, offset,
    });
    if (error) throw new Error(`${bucket}: ${error.message}`);
    if (!data?.length) break;
    for (const entry of data) {
      const path = `${prefix}/${entry.name}`;
      // A folder is a synthetic row with no id — recurse; anything else is an object.
      if (entry.id === null) found.push(...await listUnder(admin, bucket, path, depth + 1));
      else found.push(path);
    }
    if (data.length < PAGE) break;
  }
  return found;
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });

  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members').select('company_id,is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password || me.company_id !== null) {
    return NextResponse.json({ error: 'Only platform staff can delete a company.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const typed = String(body.slug ?? '').trim().toLowerCase();

  const admin = serviceClient();
  const { data: company } = await admin
    .from('companies').select('id,slug,name').eq('id', id).maybeSingle();
  if (!company) return NextResponse.json({ error: 'That company no longer exists.' }, { status: 404 });
  if (typed !== company.slug) {
    return NextResponse.json({ error: 'The slug does not match this company.' }, { status: 400 });
  }

  // 1 · Files. Nothing is destroyed until this succeeds.
  let removed = 0;
  try {
    for (const bucket of PURGE_BUCKETS) {
      const keys = await listUnder(admin, bucket, company.id);
      for (let i = 0; i < keys.length; i += PAGE) {
        const batch = keys.slice(i, i + PAGE);
        const { error } = await admin.storage.from(bucket).remove(batch);
        if (error) throw new Error(`${bucket}: ${error.message}`);
        removed += batch.length;
      }
    }
  } catch (e) {
    return NextResponse.json(
      {
        error: `Could not clear this company's files, so nothing was deleted: ${
          e instanceof Error ? e.message : 'storage error'
        }. Try again.`,
      },
      { status: 502 },
    );
  }

  // 2 · Who loses their sign-in, read BEFORE the cascade takes the rows away.
  const { data: people } = await admin
    .from('members').select('id,email').eq('company_id', company.id);

  const { error: delErr } = await admin.from('companies').delete().eq('id', company.id);
  if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });

  // 3 · Auth users last: the company is already gone, so a failure here leaves
  // an unusable login rather than a half-deleted tenant. Reported, not hidden.
  const authErrors: string[] = [];
  for (const p of people ?? []) {
    const { error } = await admin.auth.admin.deleteUser(p.id);
    if (error) authErrors.push(`${p.email}: ${error.message}`);
  }

  return NextResponse.json({
    ok: true,
    slug: company.slug,
    removedObjects: removed,
    signInsRemoved: (people?.length ?? 0) - authErrors.length,
    authErrors,
  });
}
