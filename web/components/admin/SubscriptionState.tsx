import type { SubscriptionStatus } from '@/types/db';

/**
 * What the dashboard says when the subscription is not simply fine.
 *
 * v2 darks the PUBLIC site on suspend (`company_is_active`, the [company]
 * layout's <PausedSite>) but said nothing inside the admin — so a client's team
 * could spend a morning editing inventory that nobody could see. v1 had the
 * pattern and it was right: a banner for a warning, a lock for a stop.
 *
 * Two rules hold it together:
 *   · Fail-open. A missing subscription row means active, exactly as the SQL
 *     gate treats it. A billing read that comes back empty must never lock a
 *     paying tenant out of their own tool.
 *   · Platform staff are never locked out. They are the people who fix this,
 *     and a lock screen would put the company's own Company page — the one
 *     showing what is wrong — behind the thing that is wrong.
 */

export type Billing = {
  status: SubscriptionStatus;
  expires_at: string | null;
  suspended_at: string | null;
  deleted_at: string | null;
};

/** How far ahead the contract end is worth saying out loud. */
const WARN_DAYS = 21;
/** Inside this, it stops being a note and becomes a deadline. */
const URGENT_DAYS = 7;

const DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

function on(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : DATE.format(d);
}

function daysUntil(iso: string): number | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.ceil((d.getTime() - Date.now()) / 86_400_000);
}

/** true once the public site is dark: nothing to edit that anyone can see. */
export function isPaused(b: Billing | null): boolean {
  return b !== null && b.status !== 'active';
}

/**
 * The one-line strip, above the nav and outside the scroll area, so it is on
 * every page and cannot scroll away. Returns null when there is nothing worth
 * interrupting for — which is almost always.
 */
export function BillingNotice({ billing, isStaff }: { billing: Billing | null; isStaff: boolean }) {
  if (!billing) return null;

  // Staff working inside a paused company keep the whole dashboard; they get
  // the fact, not a wall.
  if (billing.status !== 'active') {
    if (!isStaff) return null;
    return (
      <div className="ca-notice">
        <span className="ca-notice-alert">
          {billing.status === 'deleted' ? 'This company is deleted.' : 'This company is suspended.'}
        </span>
        <span>Its public site is offline.</span>
      </div>
    );
  }

  if (!billing.expires_at) return null;
  const left = daysUntil(billing.expires_at);
  if (left === null || left > WARN_DAYS) return null;

  const when = on(billing.expires_at);
  const urgent = left <= URGENT_DAYS;

  return (
    <div className="ca-notice">
      <span className={urgent ? 'ca-notice-alert' : 'font-semibold'}>
        {left < 0 ? 'Contract expired' : 'Contract ends'} <span className="ca-num">{when}</span>.
      </span>
      <span className="text-[color:var(--ca-muted)]">
        {left < 0 ? 'The public site pauses shortly.' : 'The public site pauses after that.'}
      </span>
    </div>
  );
}

/**
 * The stop. It replaces the page, not the shell — the rail stays, so the way
 * out is still one click, and every destination lands here for as long as the
 * site is dark.
 *
 * No support address: the product does not publish one anywhere, and inventing
 * one here would be worse than saying who to ask.
 */
export function SubscriptionLock({ billing }: { billing: Billing }) {
  const closed = billing.status === 'deleted';
  const since = on(closed ? billing.deleted_at : billing.suspended_at);

  return (
    <div className="mx-auto max-w-lg px-6 py-16 sm:py-24">
      <h1 className="ca-title">{closed ? 'Your account is closed.' : 'Your site is paused.'}</h1>
      <p className="mt-3 text-[13.5px] leading-relaxed text-[color:var(--ca-muted)]">
        {closed
          ? 'The public pages are offline and the data is scheduled for removal. Contact BookSFT to recover the account.'
          : 'The public pages are offline. Contact BookSFT to restore them.'}
      </p>
      {since && (
        <p className="ca-micro ca-num mt-5">
          {closed ? 'Closed' : 'Paused'} {since}
        </p>
      )}
    </div>
  );
}
