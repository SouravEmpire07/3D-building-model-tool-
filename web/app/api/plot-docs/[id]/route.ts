import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { V1_SCHEMA } from '@/lib/supabase/schema'

// Public read endpoint for a single plot document.
//
// The `plot-docs` bucket is PRIVATE, so the public plot page cannot sign URLs with
// the anon client (storage RLS grants read to admins only). Instead of opening the
// bucket to anon, this route mints a short-lived signed URL server-side with the
// service role, but only after confirming the document belongs to a PUBLISHED plot —
// the same visibility gate the public plot page enforces. No write access, no bucket
// policy change. The document id is an unguessable UUID.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params
  if (!id || !UUID_RE.test(id)) {
    return NextResponse.json({ error: 'invalid_request' }, { status: 400 })
  }

  const service = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { db: { schema: V1_SCHEMA }, auth: { persistSession: false } },
  )

  // Service role bypasses RLS, so is_published is the visibility gate.
  const { data: doc, error: docError } = await service
    .from('plot_documents')
    .select('file_url, plots!inner(projects!inner(is_published))')
    .eq('id', id)
    .single()

  const published = (
    doc?.plots as unknown as { projects?: { is_published?: boolean } } | undefined
  )?.projects?.is_published

  if (docError || !doc || !published) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  const { data: signed, error: signError } = await service.storage
    .from('plot-docs')
    .createSignedUrl(doc.file_url, 300)

  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ error: 'storage_error' }, { status: 500 })
  }

  return NextResponse.json(
    { url: signed.signedUrl },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
