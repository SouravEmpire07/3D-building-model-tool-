import Link from 'next/link';
import { CAN_WRITE_RANK } from '@/lib/admin';
import type { Project } from '@/types/db';
import type { OfficeProject } from '@/types/office';
import '@/components/admin/project/project.css';

/**
 * The manage screen for a managed-office project. Steps 1–4 open the editor
 * workspace (Phase 3: site to floors; Phase 4: units, status and leases).
 *
 * The residential manage page hands over to this as soon as it knows the
 * project is a managed office, so none of the residential layers (phases,
 * flats by bedroom count, possession dates) ever render for an office.
 */

const STEPS: { title: string; note: string; ready: boolean }[] = [
  { title: 'Site', note: 'Blank grid or an uploaded site plan, and its scale', ready: true },
  { title: 'Buildings', note: 'Group towers into buildings', ready: true },
  { title: 'Towers', note: 'Outline, floor count and floor height', ready: true },
  { title: 'Floors', note: 'Generate floors and add floor plans', ready: true },
  { title: 'Units', note: 'Draw suites, part floors and open seating; status and leases', ready: true },
];

export default function OfficeManage({
  project, rank, officeProject,
}: {
  project: Project;
  rank: number;
  officeProject: OfficeProject | null;
}) {
  const canEdit = rank >= CAN_WRITE_RANK;

  return (
    <div className="pj-page min-h-full">
      <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
        <Link href="/admin/projects" className="pj-btn pj-btn-quiet -ml-1.5 mb-5">
          <span aria-hidden>←</span> Projects
        </Link>

        <header className="min-w-0">
          <h1 className="pj-title-lg">{project.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="pj-num pj-micro">/{project.slug}</span>
            <span className="pj-micro">Managed office</span>
            <span className="pj-meta font-semibold">{project.is_published ? 'Live' : 'Draft'}</span>
            {!canEdit && <span className="pj-micro">View only</span>}
          </p>
        </header>

        {officeProject ? (
          <>
            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
              <Link href={`/admin/projects/${project.id}/office/edit`} className="pj-btn">
                {canEdit ? 'Open editor' : 'Open editor (view only)'}
              </Link>
              <Link href={`/admin/projects/${project.id}/office`} className="pj-btn pj-btn-quiet">
                Open 3D view
              </Link>
              <p className="pj-micro">
                Site scale: <span className="pj-num">{officeProject.site_m_per_px}</span> m per pixel
              </p>
            </div>

            <ol className="mt-6 flex max-w-[720px] flex-col gap-2.5">
              {STEPS.map((s, i) => (
                <li
                  key={s.title}
                  className="flex items-baseline justify-between gap-4 border-b border-[color:var(--pj-line)] pb-2.5"
                >
                  <span className="min-w-0">
                    <span className="pj-num pj-micro mr-2">{i + 1}</span>
                    <span className="font-semibold">{s.title}</span>
                    <span className="pj-micro ml-2">{s.note}</span>
                  </span>
                  {s.ready ? (
                    <Link href={`/admin/projects/${project.id}/office/edit`} className="pj-link pj-micro shrink-0">
                      Open
                    </Link>
                  ) : (
                    <span className="pj-micro shrink-0">Coming in Phase 4</span>
                  )}
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p role="status" className="pj-alert-t mt-6 max-w-[68ch] text-[12.5px] font-medium">
            This project is missing its office settings. Ask platform support.
          </p>
        )}
      </div>
    </div>
  );
}
