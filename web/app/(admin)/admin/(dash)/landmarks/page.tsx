import Link from 'next/link';
import { createServerClient } from '@/lib/supabase/server';
import { requireMember } from '@/lib/admin';
import type { Landmark } from '@/types/db';
import LandmarkManager from '@/components/admin/LandmarkManager';

export const dynamic = 'force-dynamic';

/** Bengaluru — only the opening camera when a company has no located project yet. */
const FALLBACK_CENTRE: [number, number] = [77.5946, 12.9716];

export default async function LandmarksPage() {
  const { company, member, isStaff } = await requireMember();

  if (!company) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-7 sm:py-8">
        <h1 className="text-[24px] font-bold tracking-tight">Landmarks</h1>
        <div className="panel mt-6 p-6">
          <p className="text-[15px] font-semibold">Pick a company first</p>
          <p className="mt-1.5 text-[13.5px] text-[color:var(--color-muted)]">
            Landmarks belong to a company and are shared by all of its projects. Enter a
            company from Overview to manage its landmarks.
          </p>
          <Link href="/admin/platform" className="btn mt-4">Go to Overview</Link>
        </div>
      </div>
    );
  }

  const db = await createServerClient();
  const [{ data: rows }, { data: located }] = await Promise.all([
    db.from('landmarks').select('*').eq('company_id', company.id).order('name'),
    db
      .from('projects')
      .select('latitude,longitude')
      .eq('company_id', company.id)
      .not('latitude', 'is', null)
      .limit(1),
  ]);

  const landmarks = (rows as Landmark[] | null) ?? [];
  const first = located?.[0];
  const centre: [number, number] =
    first?.longitude != null && first?.latitude != null
      ? [Number(first.longitude), Number(first.latitude)]
      : FALLBACK_CENTRE;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-7 sm:py-8">
      <header>
        <h1 className="text-[24px] font-bold tracking-tight">Landmarks</h1>
        <p className="mt-0.5 max-w-2xl text-[13.5px] text-[color:var(--color-muted)]">
          What&rsquo;s nearby, shown on the map with the distance from each project.
        </p>
      </header>

      <LandmarkManager
        companyId={company.id}
        landmarks={landmarks}
        centre={centre}
        maptilerKey={process.env.NEXT_PUBLIC_MAPTILER_KEY ?? ''}
        canEdit={isStaff || member.is_owner}
      />
    </div>
  );
}
