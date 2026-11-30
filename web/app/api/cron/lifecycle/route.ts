import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { PURGE_BUCKETS } from '@/lib/storage';
import type { CompanySubscription, Database } from '@/types/db';

/**
 * Daily company lifecycle (Vercel Cron — see vercel.json).
 *
 *   active,    past expires_at                      → suspended  (site goes dark)
 *   suspended, past suspend_grace_days              → deleted    (soft; recoverable)
 *   deleted,   past PURGE_AFTER_DAYS                → PURGED     (irreversible)
 *
 * The purge is the only irreversible step, and its order is the whole trick:
 * STORAGE FIRST. Deleting the company row cascades away the projects, units and
 * members, and with them every record of which objects and which auth users
 * belonged to it — the bytes would then sit in the buckets forever with nothing
 * left to name them. So: read the member ids, empty the four `{companyId}/…`
 * prefixes, delete the row, then delete the auth users.
 *
 * A storage failure aborts that company and leaves its row alone, so tomorrow's
 * run tries again. Every step is idempotent: the transitions are filtered on the
 * status they move OUT of, and a purge of a company that is already half gone
 * simply finds nothing to do.
 */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Days a soft-deleted company is kept before its data is destroyed. */
const PURGE_AFTER_DAYS = 30;

const DAY_MS = 86_400_000;

type Summary = {
  ran_at: string;
  suspended: string[];
  soft_deleted: string[];
  purged: string[];
  errors: string[];
};

function serviceClient() {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}

type Db = ReturnType<typeof serviceClient>;

/**
 * Every object under a prefix, walked breadth-first — storage `list` returns one
 * level at a time, and a folder is an entry whose `id` is null.
 */
async function listPrefix(db: Db, bucket: string, prefix: string): Promise<string[]> {
  const files: string[] = [];
  const dirs: string[] = [prefix];

  while (dirs.length) {
    const dir = dirs.pop()!;
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await db.storage.from(bucket).list(dir, { limit: 100, offset });
      if (error) throw new Error(`${bucket}:${dir}: ${error.message}`);
      if (!data || data.length === 0) break;
      for (const entry of data) {
        const path = `${dir}/${entry.name}`;
        if (entry.id === null) dirs.push(path);
        else files.push(path);
      }
      if (data.length < 100) break;
    }
  }
  return files;
}

/** Empties `{companyId}/…` in every bucket a company owns, lease documents included. Throws if anything refuses. */
async function purgeStorage(db: Db, companyId: string): Promise<number> {
  let removed = 0;
  for (const bucket of PURGE_BUCKETS) {
    const files = await listPrefix(db, bucket, companyId);
    for (let i = 0; i < files.length; i += 100) {
      const chunk = files.slice(i, i + 100);
      const { error } = await db.storage.from(bucket).remove(chunk);
      if (error) throw new Error(`${bucket}: ${error.message}`);
      removed += chunk.length;
    }
  }
  return removed;
}

type LogDetail = Record<string, string | number | null>;

async function log(db: Db, companyId: string, action: string, after: LogDetail) {
  await db.from('activity_log').insert({
    // A purge's log row must OUTLIVE the company, and activity_log.company_id
    // cascades — so the id goes in entity_id instead.
    company_id: action === 'lifecycle.purge' ? null : companyId,
    entity_type: 'company',
    entity_id: companyId,
    action,
    is_staff: true,
    after,
  });
}

async function run(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    if (req.headers.get('authorization') !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === 'production') {
    // Refuse to run unauthenticated in prod — set CRON_SECRET in Vercel env.
    return NextResponse.json({ error: 'cron_secret_not_configured' }, { status: 500 });
  }

  const db = serviceClient();
  const now = new Date();
  const iso = now.toISOString();
  const out: Summary = { ran_at: iso, suspended: [], soft_deleted: [], purged: [], errors: [] };

  // ── 1 · Expired → suspended ───────────────────────────────────────────────
  // Filtered on status = 'active', so re-running cannot re-stamp suspended_at.
  {
    const { data, error } = await db
      .from('company_subscriptions')
      .update({ status: 'suspended', suspended_at: iso })
      .eq('status', 'active')
      .not('expires_at', 'is', null)
      .lte('expires_at', iso)
      .select('company_id');
    if (error) out.errors.push(`suspend: ${error.message}`);
    for (const row of data ?? []) {
      out.suspended.push(row.company_id);
      await log(db, row.company_id, 'lifecycle.suspend', { reason: 'expired', at: iso });
    }
  }

  // ── 2 · Suspended beyond the grace period → soft delete ───────────────────
  // The grace period is per company, so the arithmetic happens here rather than
  // in a filter: PostgREST cannot compare a column against a column + interval.
  {
    const { data, error } = await db
      .from('company_subscriptions')
      .select('company_id, suspended_at, suspend_grace_days')
      .eq('status', 'suspended')
      .not('suspended_at', 'is', null);
    if (error) out.errors.push(`soft_delete_scan: ${error.message}`);

    const due = (data ?? [])
      .filter((s) => {
        const from = Date.parse(s.suspended_at as string);
        if (Number.isNaN(from)) return false;
        return now.getTime() >= from + (s.suspend_grace_days ?? 0) * DAY_MS;
      })
      .map((s) => s.company_id);

    if (due.length) {
      const { data: moved, error: e } = await db
        .from('company_subscriptions')
        .update({ status: 'deleted', deleted_at: iso })
        .eq('status', 'suspended')
        .in('company_id', due)
        .select('company_id');
      if (e) out.errors.push(`soft_delete: ${e.message}`);
      for (const row of moved ?? []) {
        out.soft_deleted.push(row.company_id);
        await log(db, row.company_id, 'lifecycle.soft_delete', { at: iso });
      }
    }
  }

  // ── 3 · Soft-deleted beyond the buffer → hard purge ───────────────────────
  {
    const cutoff = new Date(now.getTime() - PURGE_AFTER_DAYS * DAY_MS).toISOString();
    const { data, error } = await db
      .from('company_subscriptions')
      .select('company_id')
      .eq('status', 'deleted')
      .not('deleted_at', 'is', null)
      .lte('deleted_at', cutoff);
    if (error) out.errors.push(`purge_scan: ${error.message}`);

    for (const { company_id: companyId } of (data ?? []) as Pick<CompanySubscription, 'company_id'>[]) {
      try {
        // Read the members BEFORE anything cascades them away.
        const { data: members } = await db
          .from('members').select('id').eq('company_id', companyId);
        const memberIds = (members ?? []).map((m) => m.id);

        const objects = await purgeStorage(db, companyId);

        const { error: delErr } = await db.from('companies').delete().eq('id', companyId);
        if (delErr) throw new Error(delErr.message);

        // Cascades from companies already removed the member rows; these are the
        // auth users behind them, which nothing else cleans up.
        for (const id of memberIds) {
          const { error: authErr } = await db.auth.admin.deleteUser(id);
          if (authErr && !/not found/i.test(authErr.message)) {
            out.errors.push(`purge ${companyId}: auth user ${id}: ${authErr.message}`);
          }
        }

        out.purged.push(companyId);
        await log(db, companyId, 'lifecycle.purge', { objects, members: memberIds.length, at: iso });
      } catch (e) {
        // Leave the row where it is; tomorrow's run tries the same company again.
        out.errors.push(`purge ${companyId}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }

  return NextResponse.json({ ok: out.errors.length === 0, ...out });
}

export async function GET(req: NextRequest) { return run(req); }
/** Manual trigger from a terminal, same secret. */
export async function POST(req: NextRequest) { return run(req); }
