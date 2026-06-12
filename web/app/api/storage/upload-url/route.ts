import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient as createSessionClient } from '@/lib/supabase/server'
import type { Database } from '@/types/database'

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

export async function POST(request: NextRequest) {
  // Validate admin session via cookie-based SSR client
  const sessionClient = await createSessionClient()
  const {
    data: { user },
  } = await sessionClient.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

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

  // Use service role to generate the signed upload URL (bypasses bucket RLS)
  const serviceClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const { data, error } = await serviceClient.storage
    .from(bucket)
    .createSignedUploadUrl(path, { upsert: true })

  if (error || !data) {
    return NextResponse.json({ error: 'storage_error' }, { status: 500 })
  }

  // plot-docs is a private bucket — callers must request signed read URLs separately
  if (bucket === 'plot-docs') {
    return NextResponse.json({ upload_url: data.signedUrl })
  }

  const { data: publicData } = serviceClient.storage.from(bucket).getPublicUrl(path)

  return NextResponse.json({
    upload_url: data.signedUrl,
    public_url: publicData.publicUrl,
  })
}
