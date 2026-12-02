import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/acting-company';
import type { Database } from '@/types/db';

/**
 * Delete one enquiry.
 *
 * Service role, because `enquiries` deliberately has no DELETE policy — the
 * table carries read and update policies only, so a browser-side delete would
 * silently affect zero rows and look like it worked.
 *
 * Authorisation is the caller's OWN member row, never anything the browser
 * sends: active platform staff may remove any enquiry; an active company
 * member may remove one belonging to their own company. That mirrors
 * `enquiries_member_update`, which already lets any member of the company edit
 * one — a lead nobody may tidy up is a list that dies after week one.
 */
export const runtime = 'nodejs';

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });

  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members').select('company_id,is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password) return NextResponse.json({ error: 'Not permitted.' }, { status: 403 });

  const admin = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const { data: row } = await admin
    .from('enquiries').select('id,company_id').eq('id', id).maybeSingle();
  if (!row) return NextResponse.json({ error: 'That enquiry no longer exists.' }, { status: 404 });

  const isStaff = me.company_id === null;
  if (!isStaff && row.company_id !== me.company_id) {
    return NextResponse.json({ error: 'Not permitted.' }, { status: 403 });
  }

  const { error } = await admin.from('enquiries').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
