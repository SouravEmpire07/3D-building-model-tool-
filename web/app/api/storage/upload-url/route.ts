import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import type { Database } from '@/types/db';
import {
  BUCKET_MIME, companyIdOf, isBucket, isPublicBucket, isSafePath, publicUrl,
} from '@/lib/storage';

/**
 * Mints a signed upload URL. The browser then PUTs the file straight to
 * Supabase — no file bytes ever pass through Next.
 *
 * Who may upload: an ACTIVE member, not merely an authenticated user. Where:
 * a company member only under `{their company id}/…`; platform staff anywhere,
 * but still under some company id so the namespace invariant holds for every
 * object. Everything is checked against the CALLER's session, never against a
 * company id sent by the browser.
 *
 * POST { bucket, path, contentType }
 *  →  { signedUrl, token, path, publicUrl }   publicUrl is null for `documents`
 */
export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members').select('company_id, is_active, must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password) return NextResponse.json({ error: 'Not permitted.' }, { status: 403 });
  const isStaff = me.company_id === null;

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });

  const bucket = body.bucket;
  const path = String(body.path ?? '');
  const contentType = String(body.contentType ?? '');

  if (!isBucket(bucket)) {
    return NextResponse.json({ error: 'Unknown bucket.' }, { status: 400 });
  }
  if (!isSafePath(path) || !companyIdOf(path)) {
    return NextResponse.json({ error: 'Invalid path.' }, { status: 400 });
  }
  if (!BUCKET_MIME[bucket].test(contentType)) {
    return NextResponse.json({ error: 'That file type is not accepted here.' }, { status: 400 });
  }
  if (!isStaff && !path.startsWith(`${me.company_id}/`)) {
    return NextResponse.json({ error: 'You can only upload to your own company.' }, { status: 403 });
  }

  const service = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  // upsert: fixed paths (site-plan, hero, floor-plan) are replaced in place.
  const { data, error } = await service.storage
    .from(bucket)
    .createSignedUploadUrl(path, { upsert: true });
  if (error || !data) {
    return NextResponse.json({ error: 'Could not prepare the upload.' }, { status: 500 });
  }

  return NextResponse.json({
    signedUrl: data.signedUrl,
    token: data.token,
    path: data.path,
    publicUrl: isPublicBucket(bucket) ? publicUrl(bucket, path) : null,
  });
}
