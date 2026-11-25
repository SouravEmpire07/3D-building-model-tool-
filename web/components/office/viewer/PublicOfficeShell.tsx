'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import type { Scene } from '@/lib/office/scene';
import OfficeViewer from './OfficeViewer';

type Props = { scene: Scene; companyId: string; projectId: string; projectSlug: string; projectName: string };

/**
 * The public plan page's managed-office view (Phase 5). Never passes
 * `projectId`/`canSetStatus`/`privateByUnit` — the public card has no status
 * menu and no staff facts — only `enquiry`. `?unit=` (from an office unit's own
 * URL) is read here on the client so the page stays statically generated.
 */
export default function PublicOfficeShell(props: Props) {
  return (
    <Suspense fallback={<Viewer {...props} unitId={null} />}>
      <WithDeepLink {...props} />
    </Suspense>
  );
}

function WithDeepLink(props: Props) {
  const unitId = useSearchParams().get('unit');
  return <Viewer {...props} unitId={unitId} />;
}

function Viewer({ scene, companyId, projectId, projectSlug, projectName, unitId }: Props & { unitId: string | null }) {
  return (
    <OfficeViewer
      className="h-full"
      scene={scene}
      initialUnitId={unitId}
      enquiry={{ companyId, projectId }}
      liveProjectId={projectId}
      homeLink={{ href: `/${projectSlug}`, label: projectName }}
    />
  );
}
