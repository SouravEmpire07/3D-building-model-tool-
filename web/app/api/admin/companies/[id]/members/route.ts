import { createClient } from '@supabase/supabase-js';
import { type NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/server';
import { isUuid } from '@/lib/acting-company';
import type { Database, Member } from '@/types/db';

/**
 * Change a company member's flags (platform staff only).
 *
 * Body: { memberId, isActive?, isOwner? }. The member must belong to the
 * company in the URL — staff rows (company_id null) and other companies'
 * members are unreachable here whatever id is sent.
 */
export const runtime = 'nodejs';

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: companyId } = await params;

  const caller = await createServerClient();
  const { data: { user } } = await caller.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const { data: me } = await caller
    .from('members').select('company_id,is_active,must_change_password').eq('id', user.id).maybeSingle();
  if (!me?.is_active || me.must_change_password || me.company_id !== null) {
    return NextResponse.json({ error: 'Only platform staff can manage members here.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const memberId: unknown = body.memberId;
  if (!isUuid(companyId) || !isUuid(memberId)) {
    return NextResponse.json({ error: 'Malformed request.' }, { status: 400 });
  }

  const patch: Partial<Pick<Member, 'is_active' | 'is_owner'>> = {};
  if (typeof body.isActive === 'boolean') patch.is_active = body.isActive;
  if (typeof body.isOwner === 'boolean') patch.is_owner = body.isOwner;
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 });
  }

  const admin = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const { data: target } = await admin
    .from('members').select('id,company_id,is_owner,is_active').eq('id', memberId).maybeSingle();
  if (!target || target.company_id !== companyId) {
    return NextResponse.json({ error: 'No such member in this company.' }, { status: 404 });
  }

  // Never leave a company without an active owner: nobody could invite anyone
  // again. Staff can always make someone else the owner first.
  const next = {
    is_owner: patch.is_owner ?? target.is_owner,
    is_active: patch.is_active ?? target.is_active,
  };
  const losingOwner = target.is_owner && target.is_active && !(next.is_owner && next.is_active);
  if (losingOwner) {
    const { count } = await admin
      .from('members')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('is_owner', true)
      .eq('is_active', true)
      .neq('id', memberId);
    if (!count) {
      return NextResponse.json(
        { error: 'A company needs at least one active owner. Make someone else the owner first.' },
        { status: 409 },
      );
    }
  }

  const { data: updated, error } = await admin
    .from('members').update(patch).eq('id', memberId).select('*').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, member: updated });
}
