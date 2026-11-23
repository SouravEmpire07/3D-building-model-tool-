import type { ContractPeriod, ProjectKind, SubscriptionStatus } from '@/types/db';
import { inr } from '@/lib/format';

/**
 * The vocabulary of a company record: statuses, limits, dates, money and the
 * lifecycle clock. Shared by the ledger, the manage screen and their forms.
 *
 * Everything here is pure and timezone-pinned on purpose. These strings are
 * rendered on the server AND rehydrated on the client, so a formatter that
 * read the machine's zone would print two different dates for one instant and
 * React would warn about it. Day markers (`expires_at` and everything derived
 * from it) are written at 23:59:59.999Z by the create/patch routes, so they
 * are read back in UTC — the same calendar day the operator typed.
 */

export const PROJECT_KINDS: ProjectKind[] = ['plotted', 'apartment', 'villa', 'mixed', 'managed_office'];

export const KIND_LABEL: Record<ProjectKind, string> = {
  plotted: 'Plotted',
  apartment: 'Apartment',
  villa: 'Villa',
  mixed: 'Mixed',
  managed_office: 'Managed office',
};

/* ── status ───────────────────────────────────────────────────────────────
 * Active is the norm, so Active says nothing at all: no chip, no dot, no
 * colour. Only a status that is costing something announces itself, and it
 * does it as a word in the one red this surface owns.
 *
 * That is also why brand emerald never appears here even though emerald IS
 * the live state on controls: a green marker beside every second row of a
 * client table is exactly where #098169 could be misread as the locked
 * inventory colour available #22c55e.
 */

export const SUB_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
  deleted: 'Soft-deleted',
};

function asStatus(value: string | null | undefined): SubscriptionStatus | null {
  return value === 'active' || value === 'suspended' || value === 'deleted' ? value : null;
}

/**
 * What to print beside a name. `null` for the healthy case — the whole point
 * is that a screen of working clients carries no state words at all.
 */
export function statusNote(
  value: string | null | undefined,
): { text: string; bad: boolean } | null {
  const s = asStatus(value);
  if (s === 'active') return null;
  if (s) return { text: SUB_STATUS_LABEL[s], bad: true };
  return { text: value || 'No subscription', bad: false };
}

/* ── limits ───────────────────────────────────────────────────────────────── */

export type LimitState = 'unlimited' | 'ok' | 'at' | 'over';

/** `max_projects_by_kind` is jsonb; anything that is not a whole count is dropped. */
export function parseKindLimits(json: unknown): Partial<Record<ProjectKind, number>> {
  const out: Partial<Record<ProjectKind, number>> = {};
  if (!json || typeof json !== 'object' || Array.isArray(json)) return out;
  const raw = json as Record<string, unknown>;
  for (const kind of PROJECT_KINDS) {
    const n = Number(raw[kind]);
    if (Number.isFinite(n) && n >= 0) out[kind] = Math.floor(n);
  }
  return out;
}

/** `null` limit is unlimited. In per-kind mode a MISSING key is 0, not unlimited. */
export function limitState(used: number, limit: number | null): LimitState {
  if (limit === null) return 'unlimited';
  if (used > limit) return 'over';
  if (used >= limit) return 'at';
  return 'ok';
}

/**
 * A limit reading. No cap means no denominator at all — an infinity glyph is a
 * symbol standing in for "there is nothing to compare against", and the
 * absence says it better.
 */
export function usage(used: number, limit: number | null): string {
  return limit === null ? String(used) : `${used} / ${limit}`;
}

/**
 * How a limit reading is emphasised. There is no second accent to reach for,
 * so a cap that has been REACHED is marked by weight and by going full-ink,
 * and only a cap that has been BREACHED — which is already costing money —
 * spends the red.
 */
export const LIMIT_TONE: Record<LimitState, string> = {
  unlimited: '',
  ok: '',
  at: 'font-semibold text-[color:var(--pl-ink)]',
  over: 'pl-alert-t font-semibold',
};

/* ── dates ────────────────────────────────────────────────────────────────── */

const DAY_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric',
});

/** "07 Sep 2026", or "—". Never the viewer's timezone. */
export function day(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '—' : DAY_FMT.format(t);
}

/** The `<input type="date">` value for a stored instant, read in UTC. */
export function dateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t).toISOString().slice(0, 10);
}

export const PURGE_AFTER_DAYS = 30;
const DEFAULT_GRACE_DAYS = 14;
const DAY_MS = 86_400_000;

function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * DAY_MS).toISOString();
}

/**
 * Whole days from `now` to `iso` — negative once it is past. Callers pass `now`
 * so a server render and its hydration agree on the number.
 */
export function daysUntil(iso: string | null | undefined, now: number): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - now) / DAY_MS);
}

/** "in 12 days" / "tomorrow" / "today" / "6 days ago". */
export function relativeDays(days: number | null): string {
  if (days === null) return '';
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
}

/* ── money ────────────────────────────────────────────────────────────────── */

export const PERIOD_LABEL: Record<ContractPeriod, string> = {
  monthly: 'per month',
  annual: 'per year',
  one_time: 'one-time',
};

export const CURRENCIES = ['INR', 'USD', 'AED', 'GBP', 'EUR', 'SGD'];

/**
 * Exact, currency-correct. A contract is a number someone agreed to — never
 * rounded into a lakh here, and a total is never invented from parts.
 */
export function money(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
): string | null {
  if (amount === null || amount === undefined || amount === '') return null;
  const n = Number(amount);
  if (!Number.isFinite(n)) return null;
  const code = (currency || 'INR').toUpperCase();
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: code,
      maximumFractionDigits: Number.isInteger(n) ? 0 : 2,
    }).format(n);
  } catch {
    // An unknown 3-letter code must still render as money, not a bare number.
    return `${code} ${n.toLocaleString('en-IN')}`;
  }
}

/** The house short form (₹2.4 Cr), as a secondary reading for large rupee sums. */
export function moneyShort(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
): string | null {
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 1e5) return null;
  if ((currency || 'INR').toUpperCase() !== 'INR') return null;
  return inr(n);
}

/* ── lifecycle ────────────────────────────────────────────────────────────── */

export type LifecycleInput = {
  status: string;
  expires_at: string | null;
  suspend_grace_days: number | null;
  suspended_at: string | null;
  deleted_at: string | null;
};

export type Lifecycle = {
  status: SubscriptionStatus | null;
  graceDays: number;
  /** When the site goes dark. Already past for a suspended company. */
  suspendsAt: string | null;
  /** When the record soft-deletes (still recoverable). */
  softDeletesAt: string | null;
  /** When the cleaner cron destroys it for good. */
  purgesAt: string | null;
};

/**
 * The whole clock in one place: active → (expires_at) → suspended →
 * (+ suspend_grace_days) → soft-deleted → (+ 30 days) → purged.
 *
 * Dates are projected from whichever stage the company is actually in, so a
 * company suspended by hand today shows a real soft-delete date rather than
 * one derived from an expiry that never fired.
 */
export function lifecycle(sub: LifecycleInput | null): Lifecycle {
  const status = asStatus(sub?.status);
  const graceDays = sub?.suspend_grace_days ?? DEFAULT_GRACE_DAYS;
  if (!sub || !status) {
    return { status, graceDays, suspendsAt: null, softDeletesAt: null, purgesAt: null };
  }

  if (status === 'deleted') {
    const deletedAt = sub.deleted_at;
    return {
      status,
      graceDays,
      suspendsAt: sub.suspended_at,
      softDeletesAt: deletedAt,
      purgesAt: deletedAt ? addDays(deletedAt, PURGE_AFTER_DAYS) : null,
    };
  }

  if (status === 'suspended') {
    const suspendedAt = sub.suspended_at;
    const softDeletesAt = suspendedAt ? addDays(suspendedAt, graceDays) : null;
    return {
      status,
      graceDays,
      suspendsAt: suspendedAt,
      softDeletesAt,
      purgesAt: softDeletesAt ? addDays(softDeletesAt, PURGE_AFTER_DAYS) : null,
    };
  }

  const suspendsAt = sub.expires_at;
  const softDeletesAt = suspendsAt ? addDays(suspendsAt, graceDays) : null;
  return {
    status,
    graceDays,
    suspendsAt,
    softDeletesAt,
    purgesAt: softDeletesAt ? addDays(softDeletesAt, PURGE_AFTER_DAYS) : null,
  };
}
