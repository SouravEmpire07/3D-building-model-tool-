import { PURGE_AFTER_DAYS, day, daysUntil, relativeDays } from '@/components/admin/platform/record';
import type { Lifecycle } from '@/components/admin/platform/record';

/**
 * The clock, spelled out before it fires.
 *
 * A date that quietly darkens a paying client's public site is exactly the
 * kind of thing that must be legible in advance, so each stage carries its real
 * date, how far away it is, and what the client will actually experience. The
 * stage that has not happened yet is the one that is emphasised; everything
 * behind it recedes.
 *
 * Presentational and pure — `now` is passed in so the server render and its
 * hydration cannot disagree about what "in 12 days" means.
 */
export default function LifecycleClock({
  lifecycle, status, hasSubscription, now,
}: {
  lifecycle: Lifecycle;
  status: string | null;
  hasSubscription: boolean;
  now: number;
}) {
  const { suspendsAt, softDeletesAt, purgesAt, graceDays } = lifecycle;

  if (!suspendsAt && !softDeletesAt && !purgesAt) {
    return (
      <p className="pl-meta leading-relaxed">
        {hasSubscription
          ? 'No expiry. Nothing is scheduled.'
          : 'No subscription row — no limits and no expiry. The site is live.'}
      </p>
    );
  }

  const stages = [
    {
      key: 'suspend',
      label: status === 'active' ? 'Auto-suspends' : 'Suspended',
      iso: suspendsAt,
      // Each stage keeps one fragment, because a date on its own does not say
      // what it fires — and these three fire at a paying client's public site.
      detail: 'Public site goes dark. Their admin still opens.',
    },
    {
      key: 'soft',
      label: status === 'deleted' ? 'Soft-deleted' : 'Then soft-deletes',
      iso: softDeletesAt,
      detail: `${graceDays} days on. Recoverable — set the status back to Active.`,
    },
    {
      key: 'purge',
      label: 'Then purged',
      iso: purgesAt,
      detail: `${PURGE_AFTER_DAYS} days on. Destroyed for good, nothing recoverable.`,
    },
  ];

  // The first stage still in the future is the one being watched; the ones
  // behind it are history and are drawn as history.
  const nextIndex = stages.findIndex((s) => {
    const d = daysUntil(s.iso, now);
    return d !== null && d >= 0;
  });

  return (
    <ol className="flex flex-col">
      {stages.map((stage, i) => {
        const days = daysUntil(stage.iso, now);
        const past = days !== null && days < 0;
        const isNext = i === nextIndex;
        const soon = isNext && days !== null && days <= 30;
        return (
          <li
            key={stage.key}
            className="relative flex gap-3 pb-3.5 last:pb-0"
          >
            {/* The rail is one hairline through the whole sequence; the marker
                on it is filled only for the stage that has not happened yet. */}
            <span aria-hidden className="relative flex w-2 shrink-0 justify-center">
              {i < stages.length - 1 && (
                <span className="absolute top-2.5 bottom-0 w-px bg-[color:var(--pl-line)]" />
              )}
              <span
                className={`relative mt-[5px] h-2 w-2 shrink-0 rounded-full ${
                  isNext
                    ? (past ? 'bg-[color:var(--pl-alert)]' : 'bg-[color:var(--pl-ink)]')
                    : past
                      ? 'bg-[color:var(--pl-line-strong)]'
                      : 'border border-[color:var(--pl-line-strong)]'
                }`}
              />
            </span>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className={`text-[12.5px] font-semibold ${past ? 'text-[color:var(--pl-muted)]' : ''}`}>
                  {stage.label}
                </span>
                <span className={`pl-num text-[12.5px] ${past ? 'text-[color:var(--pl-faint)]' : ''}`}>
                  {stage.iso ? day(stage.iso) : 'not scheduled'}
                </span>
                {days !== null && (
                  <span className={`text-[12px] ${
                    past ? 'text-[color:var(--pl-faint)]'
                      : soon ? 'font-semibold text-[color:var(--pl-ink)]'
                        : 'text-[color:var(--pl-muted)]'
                  }`}>
                    {relativeDays(days)}
                  </span>
                )}
              </div>
              <p className={`mt-0.5 text-[12px] leading-relaxed ${
                past ? 'text-[color:var(--pl-faint)]' : 'text-[color:var(--pl-muted)]'
              }`}>
                {stage.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
