'use client';

import dynamic from 'next/dynamic';
import type { BuildingWithFloors } from '@/lib/queries';
import type { Project, Unit, UnitShape } from '@/types/db';

/**
 * Client boundary for the viewer.
 *
 * `next/dynamic` with `ssr: false` is only legal inside a Client Component —
 * calling it from the page (a Server Component) is a build-time error, not a
 * type error, so it fails at request time. This one-line shell is what makes
 * the option available; the viewer itself is unchanged.
 *
 * It stays client-only on purpose: the viewer measures the viewport and the
 * plan image's natural size, neither of which exists on the server.
 */
const SitePlanViewer = dynamic(() => import('./SitePlanViewer'), {
  ssr: false,
  loading: () => <div className="h-full w-full bg-[color:var(--color-paper-2)]" />,
});

export default function PlanShell(props: {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  shapes: UnitShape[];
}) {
  return <SitePlanViewer {...props} />;
}
