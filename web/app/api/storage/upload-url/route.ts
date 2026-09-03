import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient as createSessionClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'
import { V1_SCHEMA } from '@/lib/supabase/schema'

const ALLOWED_BUCKETS = [
  'site-plans',
  'plot-gallery',
  'plot-360',
  'plot-docs',
  'brochures',
  'thumbnails',
  'project-media',
] as const

type AllowedBucket = (typeof ALLOWED_BUCKETS)[number]

// Per-bucket content-type allowlist (defense in depth alongside the bucket's own
// allowed_mime_types). project-media is a general bucket (images, pdf, spreadsheets,
// video) so it uses a broad category check.
const BUCKET_MIME: Record<AllowedBucket, RegExp> = {
  'site-plans': /^(image\/(png|jpeg|webp)|application\/pdf)$/,
  'thumbnails': /^image\/(png|jpeg|webp)$/,
  'brochures': /^(application\/pdf|image\/(png|jpeg))$/,
  'plot-gallery': /^image\/(png|jpeg|webp)$/,
  'plot-360': /^image\/(png|jpeg|webp)$/,
  'plot-docs': /^(application\/pdf|image\/(png|jpeg))$/,
  'project-media': /^(image\/|video\/|application\/pdf$|application\/vnd\.|text\/csv$)/,
}

// Reject path traversal / absolute paths / odd characters so a caller can't write
// outside the intended key space.
function isSafePath(p: string): boolean {
  return (
    p.length > 0 &&
    p.length <= 256 &&
    !p.startsWith('/') &&
    !p.includes('..') &&
    !p.includes('//') &&
    !p.includes('\\') &&
    /^[A-Za-z0-9/._-]+$/.test(p)
  )
}

export async function POST(request: NextRequest) {
  // 1) Must be a signed-in, ACTIVE ADMIN — not merely an authenticated user.
  const sessionClient = await createSessionClient()
  const {
    data: { user },
  } = await sessionClient.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const { data: admin } = await sessionClient
    .from('admins')
    .select('id, company_id')
    .eq('id', user.id)
    .eq('is_active', true)
    .maybeSingle()

  if (!admin) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  // 2) Validate the request.
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }

  const { bucket, path, content_type } = body as {
    bucket?: string
    path?: string
    content_type?: string
  }

  if (!bucket || !path || !content_type) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }
  if (!ALLOWED_BUCKETS.includes(bucket as AllowedBucket)) {
    return NextResponse.json({ error: 'invalid_bucket' }, { status: 400 })
  }
  if (!isSafePath(path)) {
    return NextResponse.json({ error: 'invalid_path' }, { status: 400 })
  }
  if (!BUCKET_MIME[bucket as AllowedBucket].test(content_type)) {
    return NextResponse.json({ error: 'invalid_content_type' }, { status: 400 })
  }

  // TENANT ISOLATION: uploads are namespaced under `{companyId}/…`. A company
  // admin (non-null company_id) may only write under their OWN company's prefix,
  // so they can't overwrite another tenant's files even by guessing a project id.
  // A platform super-admin (company_id null) manages every company → unrestricted.
  if (admin.company_id && !path.startsWith(`${admin.company_id}/`)) {
    return NextResponse.json({ error: 'forbidden_path' }, { status: 403 })
  }

  // 3) Use service role to mint the signed upload URL (bypasses bucket RLS).
  const serviceClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, }
  )

  const { data, error } = await serviceClient.storage
    .from(bucket)
    .createSignedUploadUrl(path, { upsert: true })

  if (error || !data) {
    return NextResponse.json({ error: 'storage_error' }, { status: 500 })
  }

  // plot-docs is a private bucket — callers request signed read URLs separately
  if (bucket === 'plot-docs') {
    return NextResponse.json({ upload_url: data.signedUrl })
  }

  const { data: publicData } = serviceClient.storage.from(bucket).getPublicUrl(path)

  return NextResponse.json({
    upload_url: data.signedUrl,
    public_url: publicData.publicUrl,
  })
}
