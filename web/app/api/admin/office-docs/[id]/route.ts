import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { LEASE_DOCS_BUCKET } from '@/lib/storage';

/**
 * Staff-only lease document link (managed office, Phase 4).
 *
 * Everything runs on the CALLER's own session — never the service-role key:
 * - RLS on office_lease_documents returns the row only to editors and above of
 *   its project (decision 13);
 * - the lease-documents storage policies sign the link only for the same people.
 * `/api/*` is outside the proxy's admin gate, so the caller's member row is
 * checked here too (active, password change not pending), as CLAUDE.md requires.
 * Anyone else — viewer, other company, signed out — gets the same plain 404.
 */

const TTL_SECONDS = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function notFound() {
  return new NextResponse('Not found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return notFound();

  const db = await createServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return notFound();

  const { data: me } = await db
    .from('members').select('is_active, must_change_password').eq('id', user.id).maybeSingle();
  if (!me || !me.is_active || me.must_change_password) return notFound();

  const { data: doc } = await db.from('office_lease_documents').select('file_path').eq('id', id).maybeSingle();
  if (!doc || typeof doc.file_path !== 'string') return notFound();

  const { data: signed, error } = await db.storage.from(LEASE_DOCS_BUCKET).createSignedUrl(doc.file_path, TTL_SECONDS);
  if (error || !signed?.signedUrl) return notFound();

  const res = NextResponse.redirect(signed.signedUrl, 302);
  res.headers.set('Cache-Control', 'no-store');
  return res;
}
