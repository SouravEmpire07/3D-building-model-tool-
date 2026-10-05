'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import type { Project } from '@/types/db';

// maplibre-gl is a quarter of a megabyte; fetch it only when the tool is opened.
const GeoTagModal = dynamic(() => import('./GeoTagModal'), { ssr: false });

export interface GeoTagButtonProps {
  project: Project;
  /** NEXT_PUBLIC_MAPTILER_KEY, handed down from the Server Component. */
  maptilerKey: string;
  className?: string;
}

/**
 * Opens the "Pin to map" editor. The modal is portalled to document.body so a
 * transformed or animated ancestor can never clip its `position:fixed` shell.
 */
export default function GeoTagButton({
  project, maptilerKey, className = 'btn btn-ghost',
}: GeoTagButtonProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const hasImage = Boolean(project.map_overlay_image_url ?? project.site_plan_image_url);

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={!hasImage}
        title={hasImage ? undefined : 'Upload a site plan first'}
        onClick={() => setOpen(true)}
      >
        {project.geo_bounds ? 'Adjust map placement' : 'Pin to map'}
      </button>
      {open && createPortal(
        <GeoTagModal
          project={project}
          maptilerKey={maptilerKey}
          onClose={() => setOpen(false)}
          onSaved={() => { setOpen(false); router.refresh(); }}
        />,
        document.body,
      )}
    </>
  );
}
