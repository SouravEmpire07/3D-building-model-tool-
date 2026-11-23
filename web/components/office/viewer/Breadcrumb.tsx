'use client';

import { Fragment } from 'react';
import type { Scene } from '@/lib/office/scene';
import { crumbs, type View } from '@/lib/office/view-state';

export default function Breadcrumb({ view, scene, onGo }: { view: View; scene: Scene; onGo: (v: View) => void }) {
  return (
    <nav className="ov-panel ov-crumb" aria-label="Location in the compound">
      {crumbs(view, scene).map((c, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="ov-sep" aria-hidden>/</span>}
          <button
            type="button"
            aria-current={c.current ? 'true' : undefined}
            onClick={() => { if (!c.current) onGo(c.target); }}
          >
            {c.label}
          </button>
        </Fragment>
      ))}
    </nav>
  );
}
