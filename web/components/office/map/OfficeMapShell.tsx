'use client';

import dynamic from 'next/dynamic';
import type { OfficeMapViewProps } from './OfficeMapView';

/**
 * `next/dynamic` with `ssr: false` is only legal inside a Client Component (CLAUDE.md), and MapLibre needs `window`,
 * so the map view loads in the browser only. The placeholder keeps the map's background while it loads.
 */
const OfficeMapView = dynamic(() => import('./OfficeMapView'), {
  ssr: false,
  loading: () => <div className="ov-root ov-on-map" />,
});

export default function OfficeMapShell(props: OfficeMapViewProps) {
  return <OfficeMapView {...props} />;
}
