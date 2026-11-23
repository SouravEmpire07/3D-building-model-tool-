-- Generates the baseline migration from the LIVE catalog.
-- Run with search_path = pg_catalog so every name comes out schema-qualified:
--   set search_path to pg_catalog; <this query>
-- Output: one row per section (sec, ddl). Concatenate in sec order.
-- Scope: app schemas below, policies on storage.objects, storage.buckets rows,
-- the ensure_rls event trigger. Supabase-managed schemas are left alone.
with
app as (select oid, nspname from pg_namespace where nspname in ('public','private','archive','archive_private')),
rel as (
  select c.*, n.nspname from pg_class c join app n on n.oid = c.relnamespace
  where c.relkind in ('r','p','v','m')
),
fn as (
  select p.*, n.nspname from pg_proc p join app n on n.oid = p.pronamespace
  where not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
),
stmts(sec, ord, ddl) as (
  -- 01 schemas (public already exists on every Supabase project)
  select 1, nspname, format('create schema if not exists %I;', nspname)
  from app where nspname <> 'public'

  -- 02 enum types
  union all
  select 2, n.nspname || '.' || t.typname,
         format('create type %I.%I as enum (%s);', n.nspname, t.typname,
                (select string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder)
                   from pg_enum e where e.enumtypid = t.oid))
  from pg_type t join app n on n.oid = t.typnamespace where t.typtype = 'e'

  -- 03 tables (columns, defaults, not null; constraints come later)
  union all
  select 3, c.nspname || '.' || c.relname,
         format(E'create table %I.%I (\n%s\n);', c.nspname, c.relname,
                string_agg(format('  %I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
                                  case when ad.adbin is not null then ' default ' || pg_get_expr(ad.adbin, ad.adrelid) else '' end,
                                  case when a.attnotnull then ' not null' else '' end),
                           E',\n' order by a.attnum))
  from rel c
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef ad on ad.adrelid = c.oid and ad.adnum = a.attnum
  where c.relkind in ('r','p')
  group by c.nspname, c.relname

  -- 04 functions (bodies not checked at create time; see header of baseline)
  union all
  select 4, p.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         rtrim(pg_get_functiondef(p.oid), E'\n') || ';'
  from fn p where p.prokind in ('f','p')

  -- 05 primary key / unique / check / exclusion constraints
  union all
  select 5, c.nspname || '.' || c.relname || '.' || k.contype::text || '.' || k.conname,
         format('alter table only %I.%I add constraint %I %s;', c.nspname, c.relname, k.conname, pg_get_constraintdef(k.oid))
  from pg_constraint k join rel c on c.oid = k.conrelid where k.contype in ('p','u','c','x')

  -- 06 foreign keys
  union all
  select 6, c.nspname || '.' || c.relname || '.' || k.conname,
         format('alter table only %I.%I add constraint %I %s;', c.nspname, c.relname, k.conname, pg_get_constraintdef(k.oid))
  from pg_constraint k join rel c on c.oid = k.conrelid where k.contype = 'f'

  -- 07 indexes not owned by a constraint
  union all
  select 7, c.nspname || '.' || i.relname, pg_get_indexdef(x.indexrelid) || ';'
  from pg_index x join pg_class i on i.oid = x.indexrelid join rel c on c.oid = x.indrelid
  where not exists (select 1 from pg_constraint k where k.conindid = x.indexrelid and k.contype in ('p','u','x'))

  -- 08 views
  union all
  select 8, c.nspname || '.' || c.relname,
         format(E'create view %I.%I%s as\n%s', c.nspname, c.relname,
                case when c.reloptions is not null then ' with (' || array_to_string(c.reloptions, ', ') || ')' else '' end,
                rtrim(pg_get_viewdef(c.oid), ';') || ';')
  from rel c where c.relkind = 'v'

  -- 09 triggers
  union all
  select 9, c.nspname || '.' || c.relname || '.' || t.tgname,
         pg_get_triggerdef(t.oid) || ';' ||
         case t.tgenabled when 'D' then format(E'\nalter table %I.%I disable trigger %I;', c.nspname, c.relname, t.tgname) else '' end
  from pg_trigger t join rel c on c.oid = t.tgrelid where not t.tgisinternal

  -- 10 row-level security switches
  union all
  select 10, c.nspname || '.' || c.relname,
         format('alter table %I.%I enable row level security;', c.nspname, c.relname) ||
         case when c.relforcerowsecurity then format(' alter table %I.%I force row level security;', c.nspname, c.relname) else '' end
  from rel c where c.relrowsecurity

  -- 11 policies (app tables + storage.objects)
  union all
  select 11, pc.oid::regclass::text || '.' || p.polname,
         format('create policy %I on %s as %s for %s to %s%s%s;',
                p.polname, pc.oid::regclass,
                case when p.polpermissive then 'permissive' else 'restrictive' end,
                case p.polcmd when 'r' then 'select' when 'a' then 'insert' when 'w' then 'update' when 'd' then 'delete' else 'all' end,
                (select string_agg(g, ', ' order by g)
                   from (select case when r = 0 then 'public' else quote_ident(pg_get_userbyid(r)) end g from unnest(p.polroles) r) s),
                case when p.polqual is not null then E'\n  using (' || pg_get_expr(p.polqual, p.polrelid) || ')' else '' end,
                case when p.polwithcheck is not null then E'\n  with check (' || pg_get_expr(p.polwithcheck, p.polrelid) || ')' else '' end)
  from pg_policy p join pg_class pc on pc.oid = p.polrelid join pg_namespace pn on pn.oid = pc.relnamespace
  where pn.nspname in ('public','private','archive','archive_private') or pc.oid = 'storage.objects'::regclass

  -- 12 privileges: schemas, relations, columns, functions (exact, incl. revokes of defaults)
  union all
  select 12, '1.' || n.nspname,
         format('revoke all on schema %I from public, anon, authenticated, service_role;', n.nspname) ||
         coalesce((select string_agg(format(' grant %s on schema %I to %s;', a.privs, n.nspname, a.grantee), '' order by a.grantee)
                     from (select case when x.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end grantee,
                                  string_agg(lower(x.privilege_type), ', ' order by x.privilege_type) privs
                             from aclexplode(coalesce(ns.nspacl, acldefault('n', ns.nspowner))) x
                            where x.grantee <> ns.nspowner
                              and (x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon','authenticated','service_role'))
                            group by 1) a), '')
  from app n join pg_namespace ns on ns.oid = n.oid
  union all
  select 12, '2.' || c.nspname || '.' || c.relname,
         format('revoke all on table %I.%I from public, anon, authenticated, service_role;', c.nspname, c.relname) ||
         coalesce((select string_agg(format(' grant %s on table %I.%I to %s;', a.privs, c.nspname, c.relname, a.grantee), '' order by a.grantee)
                     from (select case when x.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end grantee,
                                  string_agg(lower(x.privilege_type), ', ' order by x.privilege_type) privs
                             from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x
                            where x.grantee <> c.relowner
                              and (x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon','authenticated','service_role'))
                            group by 1) a), '')
  from rel c
  union all
  select 12, '3.' || c.nspname || '.' || c.relname || '.' || a.attname,
         (select string_agg(format('grant %s (%I) on table %I.%I to %s;', lower(x.privilege_type), a.attname, c.nspname, c.relname,
                                   case when x.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end), ' ')
            from aclexplode(a.attacl) x
           where x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon','authenticated','service_role'))
  from rel c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attacl is not null
  union all
  select 12, '4.' || p.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
         format('revoke all on function %I.%I(%s) from public, anon, authenticated, service_role;', p.nspname, p.proname, pg_get_function_identity_arguments(p.oid)) ||
         coalesce((select string_agg(format(' grant execute on function %I.%I(%s) to %s;', p.nspname, p.proname, pg_get_function_identity_arguments(p.oid), a.grantee), '' order by a.grantee)
                     from (select distinct case when x.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end grantee
                             from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                            where x.grantee <> p.proowner
                              and (x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon','authenticated','service_role'))) a), '')
  from fn p where p.prokind in ('f','p')

  -- default privileges for future objects created by postgres, in every app schema
  -- INCLUDING public: a new Supabase project ships stricter public defaults than this
  -- (older) live project, so leaving them out made a fresh database differ from live
  -- for every table added later. Revoke first, then grant, so the result is exact.
  -- (supabase_admin's defaults are platform-owned and not touched.)
  union all
  select 12, '5.' || n.nspname || '.' || d.defaclobjtype::text,
         format('alter default privileges for role postgres in schema %I revoke all on %s from public, anon, authenticated, service_role;',
                n.nspname, objs) ||
         coalesce((select string_agg(format(' alter default privileges for role postgres in schema %I grant %s on %s to %s;',
                                            n.nspname, string_agg_privs, objs, grantee), '' order by grantee)
                     from (select case when x.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(x.grantee)) end grantee,
                                  string_agg(lower(x.privilege_type), ', ' order by x.privilege_type) string_agg_privs
                             from aclexplode(d.defaclacl) x where x.grantee <> d.defaclrole group by 1) g), '')
  from pg_default_acl d join app n on n.oid = d.defaclnamespace
  cross join lateral (select case d.defaclobjtype when 'r' then 'tables' when 'f' then 'functions' when 'S' then 'sequences' when 'T' then 'types' end objs) o
  where d.defaclrole = 'postgres'::regrole

  -- 13 comments
  union all
  select 13, '1.' || c.nspname || '.' || c.relname,
         format('comment on %s %I.%I is %s;', case c.relkind when 'v' then 'view' else 'table' end, c.nspname, c.relname, quote_literal(d.description))
  from rel c join pg_description d on d.objoid = c.oid and d.classoid = 'pg_class'::regclass and d.objsubid = 0
  union all
  select 13, '2.' || c.nspname || '.' || c.relname || '.' || a.attname,
         format('comment on column %I.%I.%I is %s;', c.nspname, c.relname, a.attname, quote_literal(d.description))
  from rel c join pg_attribute a on a.attrelid = c.oid
  join pg_description d on d.objoid = c.oid and d.classoid = 'pg_class'::regclass and d.objsubid = a.attnum
  union all
  select 13, '3.' || p.nspname || '.' || p.proname,
         format('comment on function %I.%I(%s) is %s;', p.nspname, p.proname, pg_get_function_identity_arguments(p.oid), quote_literal(d.description))
  from fn p join pg_description d on d.objoid = p.oid and d.classoid = 'pg_proc'::regclass
  union all
  select 13, '4.' || n.nspname || '.' || t.typname,
         format('comment on type %I.%I is %s;', n.nspname, t.typname, quote_literal(d.description))
  from pg_type t join app n on n.oid = t.typnamespace join pg_description d on d.objoid = t.oid and d.classoid = 'pg_type'::regclass
  union all
  select 13, '5.' || n.nspname,
         format('comment on schema %I is %s;', n.nspname, quote_literal(d.description))
  from app n join pg_description d on d.objoid = n.oid and d.classoid = 'pg_namespace'::regclass

  -- 14 storage buckets (configuration only, never objects)
  union all
  select 14, b.id,
         format('insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values (%L, %L, %s, %s, %s) on conflict (id) do update set name = excluded.name, public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;',
                b.id, b.name, case when b.public then 'true' else 'false' end, coalesce(b.file_size_limit::text, 'null'),
                coalesce(quote_literal(b.allowed_mime_types::text) || '::text[]', 'null'))
  from storage.buckets b

  -- 15 event triggers whose function lives in an app schema
  union all
  select 15, e.evtname,
         format('create event trigger %I on %s%s execute function %s();', e.evtname, e.evtevent,
                case when e.evttags is not null then ' when tag in (' || (select string_agg(quote_literal(t), ', ') from unnest(e.evttags) t) || ')' else '' end,
                e.evtfoid::regproc) ||
         case e.evtenabled when 'D' then format(' alter event trigger %I disable;', e.evtname) else '' end
  from pg_event_trigger e join pg_proc p on p.oid = e.evtfoid join app n on n.oid = p.pronamespace
)
select sec, count(*) n, string_agg(ddl, E'\n' order by ord) ddl
from stmts
group by sec
order by sec;
