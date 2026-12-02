import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { BUCKETS, storagePathOf } from '@/lib/storage';
import { createServerClient } from '@/lib/supabase/server';

/**
 * Public read of one document from the PRIVATE `documents` bucket.
 *
 * There is no anon storage policy on that bucket, so the public page cannot
 * sign a URL itself. This route signs one with the service role — but only
 * after confirming the document belongs to a PUBLISHED project of an active
 * company (the same gate the anon RLS on the document tables uses), or that
 * the caller is a signed-in member who may read the project (drafts). The id is
 * an unguessable UUID; the response is a 302 to a 300-second signed URL, so
 * the raw bucket path is never returned as data.
 *
 * GET /api/docs/[id]  — id may be a project_documents OR a unit_documents row.
 */
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TTL_SECONDS = 300;

function notFound() {
  return NextResponse.json({ error: 'Not found.' }, { status: 404 });
}

/**
 * A draft project's documents are still opened by the people working on it: the admin screens link here too.
 * The caller's OWN session decides — an active member, past the forced password change, whom RLS lets read the
 * project row (`can_read_project`). Anyone else gets the same 404 as before.
 */
async function staffCanRead(projectId: string): Promise<boolean> {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return false;
  const { data: me } = await caller
    .from('members').select('is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password) return false;
  const { data: project } = await caller.from('projects').select('id').eq('id', projectId).maybeSingle();
  return !!project;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return notFound();

  // Service-role client: this route is the ONLY public read path for the
  // private `documents` bucket, so it must bypass RLS and gate by hand below.
  // Every value read from it is narrowed before use.
  const service = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  let fileUrl: string | null = null;
  let projectId: string | null = null;

  const { data: pd } = await service
    .from('project_documents').select('file_url, project_id').eq('id', id).maybeSingle();
  if (pd && typeof pd.file_url === 'string' && typeof pd.project_id === 'string') {
    fileUrl = pd.file_url;
    projectId = pd.project_id;
  } else {
    const { data: ud } = await service
      .from('unit_documents').select('file_url, unit_id').eq('id', id).maybeSingle();
    if (ud && typeof ud.file_url === 'string' && typeof ud.unit_id === 'string') {
      const { data: unit } = await service
        .from('units').select('project_id').eq('id', ud.unit_id).maybeSingle();
      if (unit && typeof unit.project_id === 'string') {
        fileUrl = ud.file_url;
        projectId = unit.project_id;
      }
    }
  }
  if (!fileUrl || !projectId) return notFound();

  // Service role bypasses RLS, so this is THE visibility gate: published AND
  // the company's subscription is active. A paused tenant serves nothing.
  const { data: isPublic } = await service.rpc('project_is_public', { p_project: projectId });
  if (isPublic !== true && !(await staffCanRead(projectId))) return notFound();

  const { data: signed, error } = await service.storage
    .from(BUCKETS.documents)
    .createSignedUrl(storagePathOf(fileUrl, BUCKETS.documents), TTL_SECONDS);
  if (error || !signed?.signedUrl) {
    return NextResponse.json({ error: 'Could not open that document.' }, { status: 500 });
  }

  const res = NextResponse.redirect(signed.signedUrl, 302);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
