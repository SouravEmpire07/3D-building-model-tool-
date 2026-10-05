import Link from 'next/link';
import type { Layer, LayerKey } from './layers';
import { progress } from './layers';

/**
 * The setup, as a list you can read and jump around in.
 *
 * It is the navigation AND the status board — one list, not a rail plus a
 * summary saying the same thing twice. Every row carries what is there or what
 * is missing, so "where am I, what is done, what is next" is answered without
 * opening anything.
 *
 * Nothing is ever disabled. A blocked layer says what it is waiting for and
 * still opens, because the order is a suggestion and someone who wants to
 * price a project before they draw it is not making a mistake.
 */
export default function LayerNav({
  layers, active, base, className,
}: {
  layers: Layer[];
  active: LayerKey;
  /** `/admin/projects/{id}` */
  base: string;
  className?: string;
}) {
  const { done, total } = progress(layers);
  const record = layers.filter((l) => l.record);
  const steps = layers.filter((l) => !l.record);

  return (
    <nav aria-label="Project setup" className={className}>
      {record.map((l) => (
        <Row key={l.key} layer={l} active={active} base={base} />
      ))}

      <p className="mt-6 flex items-baseline justify-between gap-3 px-2.5 pb-2">
        <span className="pj-h3">Setup</span>
        <span className="pj-num pj-micro">{done} of {total}</span>
      </p>

      <div className="border-t border-[color:var(--pj-line)]">
        {steps.map((l) => (
          <Row key={l.key} layer={l} active={active} base={base} />
        ))}
      </div>
    </nav>
  );
}

function Row({ layer, active, base }: { layer: Layer; active: LayerKey; base: string }) {
  const here = layer.key === active;
  return (
    <Link
      href={`${base}?layer=${layer.key}`}
      aria-current={here ? 'page' : undefined}
      data-state={layer.state}
      className="pj-index-row"
    >
      <span className="min-w-0 flex-1">
        <span className="pj-index-name">{layer.label}</span>
        <span className="pj-index-detail">{layer.detail}</span>
      </span>
      <Mark state={layer.state} />
    </Link>
  );
}

/**
 * Done or not, said once and quietly. A tick is the only mark that carries a
 * colour; partial gets a hairline arc of the same weight, and everything else
 * gets a hollow one — so the column reads as a progress ladder at a glance
 * without a chip, a badge or a percentage anywhere on it.
 */
const SAID: Record<Layer['state'], string> = {
  done: 'Done',
  partial: 'In progress',
  todo: 'Not started',
  blocked: 'Waiting',
};

function Mark({ state }: { state: Layer['state'] }) {
  return (
    <span className="shrink-0" style={{ lineHeight: 1 }}>
      {state === 'done' ? (
        <span aria-hidden className="pj-tick">✓</span>
      ) : (
        <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden>
          <circle cx="6" cy="6" r="4.6" stroke="var(--pj-line-strong)" strokeWidth="1.3" />
          {/* Half filled, not a dashed arc: an open arc at this size reads as a
              stray bracket rather than as progress. */}
          {state === 'partial' && (
            <path d="M6 1.4 A4.6 4.6 0 0 1 6 10.6 Z" fill="var(--pj-line-strong)" />
          )}
        </svg>
      )}
      <span className="sr-only">{SAID[state]}</span>
    </span>
  );
}
