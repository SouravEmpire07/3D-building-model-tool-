-- ═══════════════════════════════════════════════════════════════════════════
-- Super-admin revamp: per-company commercial terms, hard limits, lifecycle.
--
-- What changes and why:
--
--  1 · `plans` dies. Pricing and limits are negotiated per company now, so a
--      shared plan catalogue is a lie the UI has to keep explaining. Every
--      number moves onto company_subscriptions, where the super admin edits it
--      directly. plan_code goes with it (max_projects is backfilled from the
--      plan first, so no tenant silently loses its ceiling).
--
--  2 · Status collapses to three states: active · suspended · deleted.
--      trialing/past_due were email-driven billing states, and this product
--      sends no email at all; canceled and suspended were the same thing wearing
--      two names. The cron moves a company through the three, by date.
--
--  3 · Limits are ENFORCED, in triggers, not in the UI. A cap that only renders
--      is decoration: ProjectForm writes `projects` straight from the browser
--      with supabase-js, and any member holding the anon key can do the same by
--      hand. A BEFORE INSERT trigger is the only gate no client can go around,
--      and it costs one indexed count per create.
--
--  4 · otp_bypass dies with the OTP screen — sign-in is email + password, one
--      step. `must_change_password` replaces it as the only login-time flag:
--      the super admin hands over a temporary password, the owner is forced to
--      replace it before reaching any admin page.
--
-- Written to be safe to re-run: every add is `if not exists`, every drop is
-- `if exists`, and the status backfill is idempotent by construction.
-- ═══════════════════════════════════════════════════════════════════════════

-- ───────────────────────────────────────────────────────────────────────────
-- 1 · company_subscriptions — reshape to the per-company contract
-- ───────────────────────────────────────────────────────────────────────────

-- Carry the plan's ceiling onto the row before the plan reference disappears.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'company_subscriptions'
      and column_name = 'plan_code'
  ) and exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'plans'
  ) then
    alter table public.company_subscriptions add column if not exists max_projects int;
    execute $sql$
      update public.company_subscriptions s
         set max_projects = p.max_projects
        from public.plans p
       where p.code = s.plan_code and s.max_projects is null
    $sql$;
  end if;
end $$;

alter table public.company_subscriptions
  add column if not exists project_limit_mode   text not null default 'total',
  add column if not exists max_projects         int,
  add column if not exists max_projects_by_kind jsonb not null default '{}'::jsonb,
  add column if not exists max_members          int,
  add column if not exists expires_at           timestamptz,
  add column if not exists suspend_grace_days   int not null default 14,
  add column if not exists deleted_at           timestamptz,
  add column if not exists contract_amount      numeric(12,2),
  add column if not exists contract_period      text,
  add column if not exists per_project_amount   numeric(12,2),
  add column if not exists currency             text not null default 'INR';

-- Dead with `plans`, or dead with the billing states that no longer exist.
-- deletion_due_at is superseded by deleted_at (a soft delete, not a warning).
--
-- billing_email and gstin are deliberately KEPT. The super-admin spec does not
-- manage them, but they are invoicing data, not plan data: a GSTIN is required
-- on a compliant B2B tax invoice in India, and billing_email already holds a
-- real value. Not listing a field in a UI spec is not an instruction to destroy
-- it, and keeping a column is reversible where dropping one is not.
alter table public.company_subscriptions
  drop column if exists plan_code,
  drop column if exists trial_ends_at,
  drop column if exists current_period_end,
  drop column if exists feature_overrides,
  drop column if exists deletion_due_at;

-- The old status CHECK names values that are about to become illegal, so it has
-- to go before the backfill. Found by definition, not by name, because the
-- inline constraint's generated name is not guaranteed.
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.company_subscriptions'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%trialing%'
  loop
    execute format('alter table public.company_subscriptions drop constraint %I', c.conname);
  end loop;
end $$;

-- trialing / past_due were live states → active. canceled was a dark site that
-- had not been deleted → suspended.
update public.company_subscriptions
   set status = case status
                  when 'trialing' then 'active'
                  when 'past_due' then 'active'
                  when 'canceled' then 'suspended'
                  else status
                end
 where status in ('trialing', 'past_due', 'canceled');

alter table public.company_subscriptions alter column status set default 'active';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.company_subscriptions'::regclass
       and conname = 'company_subscriptions_status_check'
  ) then
    alter table public.company_subscriptions
      add constraint company_subscriptions_status_check
      check (status in ('active', 'suspended', 'deleted'));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.company_subscriptions'::regclass
       and conname = 'company_subscriptions_limit_mode_check'
  ) then
    alter table public.company_subscriptions
      add constraint company_subscriptions_limit_mode_check
      check (project_limit_mode in ('total', 'per_type'));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.company_subscriptions'::regclass
       and conname = 'company_subscriptions_period_check'
  ) then
    alter table public.company_subscriptions
      add constraint company_subscriptions_period_check
      check (contract_period is null or contract_period in ('monthly', 'annual', 'one_time'));
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.company_subscriptions'::regclass
       and conname = 'company_subscriptions_caps_check'
  ) then
    alter table public.company_subscriptions
      add constraint company_subscriptions_caps_check
      check (
        (max_projects is null or max_projects >= 0)
        and (max_members is null or max_members >= 0)
        and suspend_grace_days >= 0
        and jsonb_typeof(max_projects_by_kind) = 'object'
      );
  end if;
end $$;

comment on column public.company_subscriptions.project_limit_mode is
  'total → max_projects across all kinds. per_type → max_projects_by_kind, where a MISSING key means zero allowed.';
comment on column public.company_subscriptions.max_projects is
  'null = unlimited. Only consulted when project_limit_mode = ''total''.';
comment on column public.company_subscriptions.max_projects_by_kind is
  '{"apartment":5,"plotted":2}. Only consulted when project_limit_mode = ''per_type''. A missing kind is 0, not unlimited.';
comment on column public.company_subscriptions.max_members is
  'null = unlimited. Counts ACTIVE members only.';
comment on column public.company_subscriptions.expires_at is
  'Contract end. The lifecycle cron suspends the company once this passes.';
comment on column public.company_subscriptions.suspend_grace_days is
  'Days a suspended company waits before the cron soft-deletes it.';
comment on column public.company_subscriptions.deleted_at is
  'Soft delete. Recoverable until the cron hard-purges, 30 days later.';

-- ───────────────────────────────────────────────────────────────────────────
-- 2 · Drop the plan catalogue
--
-- Its policies and its seed rows go with the table. The only dependency was
-- company_subscriptions.plan_code, dropped above, which took the FK with it.
-- ───────────────────────────────────────────────────────────────────────────

drop table if exists public.plans;

-- ───────────────────────────────────────────────────────────────────────────
-- 3 · members — one login-time flag, and it is not OTP
-- ───────────────────────────────────────────────────────────────────────────

alter table public.members
  add column if not exists must_change_password boolean not null default false;

alter table public.members drop column if exists otp_bypass;

comment on column public.members.must_change_password is
  'Set when a super admin issues a temporary password. The admin shell blocks every page until it is replaced.';

-- ───────────────────────────────────────────────────────────────────────────
-- 4 · saas_leads — our own prospects from the marketing site
--
-- Created if absent: the v2 foundation never declared it (v1 owned it), and
-- /api/saas/lead writes to it today. The shape below is v1's plus the two
-- columns the Enquiries tab needs.
-- ───────────────────────────────────────────────────────────────────────────

create table if not exists public.saas_leads (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  company_name text,
  phone        text not null,
  city         text,
  status       text not null default 'new',
  notes        text,
  created_at   timestamptz not null default now()
);

alter table public.saas_leads
  add column if not exists notes                text,
  -- Optional on the marketing form, but converting a lead into a company needs
  -- an email to provision the owner account. Without it every conversion costs
  -- a second conversation just to ask for one.
  add column if not exists email                text,
  add column if not exists converted_company_id uuid references public.companies(id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.saas_leads'::regclass
       and conname = 'saas_leads_status_check'
  ) then
    -- NOT VALID: new and updated rows are checked, historical rows are left
    -- alone rather than failing the migration on a value we never saw.
    alter table public.saas_leads
      add constraint saas_leads_status_check
      check (status in ('new', 'contacted', 'won', 'lost', 'converted')) not valid;
  end if;
end $$;

create index if not exists saas_leads_status_idx on public.saas_leads (status, created_at desc);

alter table public.saas_leads enable row level security;

-- If the table survived from v1 it carries v1's policies, which call
-- private.is_admin() — a function that moved to archive_private when v1 was
-- archived, so those policies now error the moment they are evaluated. Clear
-- whatever is there and state the rule once.
do $$
declare p record;
begin
  for p in
    select policyname from pg_policies
     where schemaname = 'public' and tablename = 'saas_leads'
  loop
    execute format('drop policy %I on public.saas_leads', p.policyname);
  end loop;
end $$;

-- Platform staff only. Inserts arrive through the service role, which bypasses
-- RLS, so there is deliberately no anon policy.
create policy saas_leads_staff_all on public.saas_leads
  for all to authenticated
  using (private.is_staff()) with check (private.is_staff());

comment on column public.saas_leads.converted_company_id is
  'Set when the lead became a tenant. Converted leads stay in the table — history beats a tidy list.';

-- ───────────────────────────────────────────────────────────────────────────
-- 5 · The public gate
--
-- Suspended and soft-deleted both dark the public site. Still FAIL-OPEN on a
-- missing row: a transient gap must never take a paying tenant offline.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function public.company_is_active(p_company uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select coalesce(
    (select s.status = 'active'
       from company_subscriptions s where s.company_id = p_company),
    true
  );
$$;

grant execute on function public.company_is_active(uuid) to anon, authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 6 · Limit enforcement
--
-- SECURITY DEFINER on purpose: the count must see EVERY project of the company,
-- and the caller's RLS may hide some of them (an editor only sees the projects
-- they are on). The advisory lock closes the race where two simultaneous
-- creates both read "one under the cap".
--
-- Fail-open on a missing subscription row, matching company_is_active: a
-- company with no row has no contract to enforce.
-- ───────────────────────────────────────────────────────────────────────────

create or replace function private.enforce_project_limit()
returns trigger language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  s    public.company_subscriptions%rowtype;
  used int;
  cap  int;
begin
  -- An update that moves neither company nor kind cannot breach anything.
  if tg_op = 'UPDATE'
     and old.company_id is not distinct from new.company_id
     and old.kind       is not distinct from new.kind then
    return new;
  end if;

  select * into s from public.company_subscriptions where company_id = new.company_id;
  if not found then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended(new.company_id::text, 0));

  if s.project_limit_mode = 'per_type' then
    -- A kind that is not listed is not sold. Missing key = 0, never unlimited.
    cap := coalesce((s.max_projects_by_kind ->> (new.kind::text))::int, 0);
    select count(*) into used
      from public.projects p
     where p.company_id = new.company_id and p.kind = new.kind and p.id <> new.id;
    if used >= cap then
      raise exception
        'Project limit reached — this account allows % % project(s) and already has %.',
        cap, new.kind, used
        using hint = 'Ask your account manager to raise the limit.';
    end if;
  else
    if s.max_projects is null then return new; end if;   -- unlimited
    select count(*) into used
      from public.projects p
     where p.company_id = new.company_id and p.id <> new.id;
    if used >= s.max_projects then
      raise exception
        'Project limit reached — this account allows % project(s) and already has %.',
        s.max_projects, used
        using hint = 'Ask your account manager to raise the limit.';
    end if;
  end if;

  return new;
end $$;

drop trigger if exists projects_enforce_limit on public.projects;
create trigger projects_enforce_limit
  before insert or update of company_id, kind on public.projects
  for each row execute function private.enforce_project_limit();

create or replace function private.enforce_member_limit()
returns trigger language plpgsql security definer
set search_path = public, private, pg_temp as $$
declare
  s    public.company_subscriptions%rowtype;
  used int;
begin
  if new.company_id is null then return new; end if;     -- platform staff
  if not new.is_active then return new; end if;          -- only active seats count

  -- Already an active member of this company before the update: nothing new.
  if tg_op = 'UPDATE'
     and old.is_active
     and old.company_id is not distinct from new.company_id then
    return new;
  end if;

  select * into s from public.company_subscriptions where company_id = new.company_id;
  if not found or s.max_members is null then return new; end if;

  perform pg_advisory_xact_lock(hashtextextended('members:' || new.company_id::text, 0));

  select count(*) into used
    from public.members m
   where m.company_id = new.company_id and m.is_active and m.id <> new.id;

  if used >= s.max_members then
    raise exception
      'Member limit reached — this account allows % active member(s) and already has %.',
      s.max_members, used
      using hint = 'Deactivate someone, or ask for a higher limit.';
  end if;

  return new;
end $$;

drop trigger if exists members_enforce_limit on public.members;
create trigger members_enforce_limit
  before insert or update of is_active, company_id on public.members
  for each row execute function private.enforce_member_limit();

grant execute on function private.enforce_project_limit() to authenticated;
grant execute on function private.enforce_member_limit()  to authenticated;

-- ───────────────────────────────────────────────────────────────────────────
-- 7 · Re-assert the subscription policies
--
-- Restated here because this migration is what makes the row commercially
-- interesting: it now carries the limits, the expiry and the contract amount.
-- Read stays own-company (the owner's decision — the commercial terms are not
-- secret from the company paying them). WRITE is staff-only, so a company can
-- never raise its own cap, clear its own expiry, or un-suspend itself.
-- ───────────────────────────────────────────────────────────────────────────

drop policy if exists subs_read on public.company_subscriptions;
create policy subs_read on public.company_subscriptions
  for select to authenticated
  using (private.is_staff() or company_id = private.member_company());

drop policy if exists subs_staff_all on public.company_subscriptions;
create policy subs_staff_all on public.company_subscriptions
  for all to authenticated
  using (private.is_staff()) with check (private.is_staff());
