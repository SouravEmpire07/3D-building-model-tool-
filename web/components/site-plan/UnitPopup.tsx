'use client';

import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import type { Unit, UnitStatus } from '@/types/db';
import { inr, sqft } from '@/lib/format';

/**
 * Quick-glance card on selection: identity, the specs that drive a decision,
 * price, and a link through to the full unit page (gallery, pricing
 * breakdown, documents, enquiry). No data fetch on open — everything here
 * already lives in the bundle the page loaded.
 *
 * On a pointer screen it DOCKS to the right edge with no scrim: the moment you
 * select a plot you must still be able to see which plot you selected (the
 * shape stays emphasised behind it). Only on a phone, where a side dock would
 * cover the plan anyway, does it become a bottom sheet over a scrim.
 *
 * Portalled to <body> so it escapes the viewer's 3D perspective context (a
 * `position:fixed` node nested inside a transformed ancestor is contained by
 * that ancestor, not the viewport — same trap as PdfViewer.tsx elsewhere in
 * this app). Pointer/wheel are stopped so the viewport's pan/zoom/hit-test
 * handlers never see events meant for this card.
 */

interface Props {
  unit: Unit;
  /** Live status (realtime overrides the row) — never read unit.status here. */
  status: UnitStatus;
  projectSlug: string;
  /** e.g. "Floor 3 of Tower A" — only known when the unit sits on a floor surface. */
  location?: string | null;
  onClose: () => void;
}

function UnitPopup({ unit, status, projectSlug, location, onClose }: Props) {
  const [mounted, setMounted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // A dialog nobody's focus ever enters is announced to nobody. Move focus in
  // on open, hand it back to whatever had it on close.
  useEffect(() => {
    if (!mounted) return;
    const previous = document.activeElement as HTMLElement | null;
    cardRef.current?.focus({ preventScroll: true });
    return () => { previous?.focus?.({ preventScroll: true }); };
  }, [mounted]);

  if (!mounted) return null;

  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const statusColor = STATUS_COLOR[status];

  const specs: [string, string][] = [
    ['Type', unit.type_label ?? (unit.bedrooms != null ? `${unit.bedrooms} BHK` : '—')],
    ['Area', sqft(unit.area_sqft)],
    ...(unit.facing ? ([['Facing', unit.facing]] as [string, string][]) : []),
    ...(location ? ([['Location', location]] as [string, string][]) : []),
  ];

  const card = (
    <div
      ref={cardRef}
      role="dialog"
      aria-modal={isMobile}
      aria-label={`Unit ${unit.identifier}`}
      tabIndex={-1}
      onClick={stop}
      onPointerDown={stop}
      onWheel={stop}
      className="plan-glass plan-glass-strong pointer-events-auto w-full"
      style={{
        maxWidth: isMobile ? '100%' : 340,
        maxHeight: isMobile ? 'calc(100dvh - 32px)' : 'calc(100dvh - 240px)',
        overflowY: 'auto',
        borderRadius: isMobile ? '16px 16px 0 0' : 14,
        animation: `${isMobile ? 'unit-pop-slide' : 'unit-pop-rise'} .26s cubic-bezier(0.16,1,0.3,1) both`,
      }}
    >
      <div
        className="flex flex-col gap-4 p-5"
        style={isMobile ? { paddingBottom: 'calc(20px + env(safe-area-inset-bottom))' } : undefined}
      >
        <div className="relative pr-8">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="plan-btn absolute -right-1 -top-1 flex h-7 w-7 items-center justify-center"
            style={{ borderRadius: 999 }}
          >
            ✕
          </button>
          <h2 className="mono text-[26px] font-bold leading-none tracking-tight">{unit.identifier}</h2>
          <div
            className="mt-2.5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-semibold"
            style={{ background: `color-mix(in srgb, ${statusColor} 22%, transparent)`, color: statusColor }}
          >
            <span className="block h-[7px] w-[7px] rounded-full" style={{ background: statusColor }} />
            {STATUS_LABEL[status]}
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5">
          {specs.map(([k, v]) => (
            <div key={k} className="flex flex-col gap-0.5">
              <dt className="plan-hd">{k}</dt>
              <dd className="mono m-0 text-[13.5px] font-medium">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="flex items-baseline justify-between gap-3 border-t border-[rgba(255,255,255,0.12)] pt-3.5">
          <span className="text-[12.5px] font-medium plan-dim">All-inclusive</span>
          <span className="mono text-[19px] font-semibold tracking-tight">{inr(unit.total_price)}</span>
        </div>

        <Link
          href={`/${projectSlug}/${encodeURIComponent(unit.identifier)}`}
          className="btn w-full justify-center"
          style={{ background: 'var(--color-accent-2)' }}
        >
          Full details ›
        </Link>
      </div>
    </div>
  );

  return createPortal(
    <>
      <style>{`
        @keyframes unit-pop-rise { from { opacity:0; transform: translateY(10px) scale(.985) } to { opacity:1; transform:none } }
        @keyframes unit-pop-slide { from { transform: translateY(100%) } to { transform: translateY(0) } }
      `}</style>
      {isMobile ? (
        <div
          onClick={onClose}
          onPointerDown={stop}
          onWheel={stop}
          className="fixed inset-0 z-[9000] flex items-end justify-center bg-[rgba(6,9,13,0.5)] backdrop-blur-[2px]"
        >
          {card}
        </div>
      ) : (
        <div
          onPointerDown={stop}
          className="pointer-events-none fixed right-3 top-1/2 z-[9000] w-[min(340px,calc(100vw-24px))] -translate-y-1/2"
        >
          {card}
        </div>
      )}
    </>,
    document.body,
  );
}

export default memo(UnitPopup);
