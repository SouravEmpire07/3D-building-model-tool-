/**
 * Plan limits — the one place that answers "may this company put another
 * project LIVE, or activate another member?".
 *
 * Creating a project is free and always allowed. The cap is charged at
 * publishing.
 *
 * There are two layers, on purpose:
 *
 *  · The DATABASE is the enforcement. `private.enforce_project_limit()` and
 *    `private.enforce_member_limit()` are BEFORE triggers, so a cap holds even
 *    though ProjectForm writes `projects` straight from the browser with the
 *    anon key. Nothing client-side can go around them.
 *  · This module is the READABLE layer: it gives a route a decision it can turn
 *    into a 409 with a sentence a human understands, and gives the Manage-company
 *    screen "3 of 5 used" without duplicating the rules.
 *
 * Both read the same row and apply the same rules. If you change one, change
 * the other — the trigger is in supabase/migrations/20260907000002_*.sql.
 *
 * Call these with a client that can SEE every row of the company: the service
 * role, or an owner/staff session. A viewer's session under-counts, because RLS
 * hides the projects they are not on, and an under-count would say yes when the
 * database is about to say no.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { CompanySubscription, Database, ProjectKind } from '@/types/db';

type Db = SupabaseClient<Database>;

export type LimitDecision = {
  allowed: boolean;
  /** Set when refused. Names the cap; safe to show verbatim. */
  reason?: string;
  /** How many already exist against this cap. */
  used: number;
  /** null = unlimited. */
  cap: number | null;
  /** Project decisions only: the cap counts this kind alone, not every project. */
  perKind?: boolean;
};

const KIND_LABEL: Record<ProjectKind, string> = {
  plotted: 'plotted',
  apartment: 'apartment',
  villa: 'villa',
  mixed: 'mixed',
  managed_office: 'managed office',
};

/**
 * A company with no subscription row has no contract to enforce, so it is
 * unlimited — the same fail-open stance as `public.company_is_active`, and for
 * the same reason: a missing row must never break a paying tenant.
 */
export async function loadSubscription(
  db: Db,
  companyId: string,
): Promise<CompanySubscription | null> {
  const { data } = await db
    .from('company_subscriptions')
    .select('*')
    .eq('company_id', companyId)
    .maybeSingle();
  return (data as CompanySubscription | null) ?? null;
}

/**
 * The ceiling that applies to one kind, or null for unlimited.
 *
 * In `per_type` mode a kind that is not listed is NOT unlimited — it is zero.
 * A company that bought apartments did not buy plotted projects.
 */
export function projectCap(sub: CompanySubscription, kind: ProjectKind): number | null {
  if (sub.project_limit_mode === 'per_type') {
    return sub.max_projects_by_kind?.[kind] ?? 0;
  }
  return sub.max_projects;
}

export async function memberUsage(db: Db, companyId: string): Promise<number> {
  const { count } = await db
    .from('members')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId)
    .eq('is_active', true);
  return count ?? 0;
}

/**
 * May this company put one more project LIVE?
 *
 * The cap moved from creation to publishing (owner's call, Sep 2026), and
 * `private.enforce_project_limit()` moved with it: it returns early unless the
 * row is, or is becoming, published. Creating a draft is therefore always
 * allowed — a client may set a project up in full and only then discover that
 * going live costs money, which is the conversation we want to be having.
 *
 * `used` counts PUBLISHED projects and excludes the one being asked about, so
 * the answer reads the same way the Publish layer prints it: "2 of 5 published".
 *
 * Lowering a cap below current usage is legal and deliberate: it blocks growth
 * and touches nothing already live. So `used > cap` is a normal state, and the
 * answer is "no more", never "unpublish something".
 */
export async function canPublishProject(
  db: Db,
  companyId: string,
  kind: ProjectKind,
  exceptProjectId?: string,
): Promise<LimitDecision> {
  const sub = await loadSubscription(db, companyId);
  if (!sub) return { allowed: true, used: 0, cap: null, perKind: false };

  const perType = sub.project_limit_mode === 'per_type';
  const cap = projectCap(sub, kind);
  if (cap === null) {
    return {
      allowed: true,
      used: await publishedUsage(db, companyId, undefined, exceptProjectId),
      cap: null,
      perKind: perType,
    };
  }

  const used = await publishedUsage(
    db, companyId, perType ? kind : undefined, exceptProjectId,
  );
  if (used < cap) return { allowed: true, used, cap, perKind: perType };

  const what = perType ? `published ${KIND_LABEL[kind]} project` : 'published project';
  const reason =
    cap === 0
      ? `This account is not set up for ${KIND_LABEL[kind]} projects. Ask your account manager to add them.`
      : `Publish limit reached — this account allows ${cap} ${what}${cap === 1 ? '' : 's'} ` +
        `and already has ${used}.`;

  return { allowed: false, reason, used, cap, perKind: perType };
}

/** Published projects against a cap, never counting the project being asked about. */
async function publishedUsage(
  db: Db,
  companyId: string,
  kind: ProjectKind | undefined,
  exceptProjectId?: string,
): Promise<number> {
  let q = db
    .from('projects')
    .select('id', { count: 'exact', head: true })
    .eq('company_id', companyId)
    .eq('is_published', true);
  if (kind) q = q.eq('kind', kind);
  if (exceptProjectId) q = q.neq('id', exceptProjectId);
  const { count } = await q;
  return count ?? 0;
}

/** May this company activate one more member? Counts ACTIVE members only. */
export async function canAddMember(db: Db, companyId: string): Promise<LimitDecision> {
  const sub = await loadSubscription(db, companyId);
  if (!sub) return { allowed: true, used: 0, cap: null };
  if (sub.max_members === null) {
    return { allowed: true, used: await memberUsage(db, companyId), cap: null };
  }

  const used = await memberUsage(db, companyId);
  if (used < sub.max_members) return { allowed: true, used, cap: sub.max_members };

  return {
    allowed: false,
    used,
    cap: sub.max_members,
    reason:
      `Member limit reached — this account allows ${sub.max_members} active ` +
      `member${sub.max_members === 1 ? '' : 's'} and already has ${used}. ` +
      `Deactivate someone, or ask for a higher limit.`,
  };
}
