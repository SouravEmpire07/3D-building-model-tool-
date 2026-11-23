-- Schema fingerprint: one md5 per category over the app schemas.
-- Run the same query on two databases; every row must match.
-- ACLs are compared by meaning (exploded, sorted; NULL = the owner's built-in
-- default), and comments by column NAME: aclitem order and attnum differ
-- between a live database and a rebuilt one without any real difference.
-- To see the items behind a mismatching category, replace the final select
-- with:  select item from items where cat = '<category>' order by item;
with
app as (select oid, nspname from pg_namespace where nspname in ('public','private','archive','archive_private')),
rel as (select c.*, n.nspname from pg_class c join app n on n.oid = c.relnamespace where c.relkind in ('r','p','v','m')),
fn as (select p.*, n.nspname from pg_proc p join app n on n.oid = p.pronamespace
       where not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')),
items(cat, item) as (
  select 'schemas', nspname::text from app
  union all
  select 'enums', n.nspname || '.' || t.typname || ':' ||
         (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid)
  from pg_type t join app n on n.oid = t.typnamespace where t.typtype = 'e'
  union all
  select 'columns', c.nspname || '.' || c.relname || '.' || a.attname || ':' || format_type(a.atttypid, a.atttypmod)
         || ':' || a.attnotnull::text || ':' || coalesce(pg_get_expr(ad.adbin, ad.adrelid), '')
  from rel c join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef ad on ad.adrelid = c.oid and ad.adnum = a.attnum
  union all
  select 'constraints', c.nspname || '.' || c.relname || '.' || k.conname || ':' || pg_get_constraintdef(k.oid)
  from pg_constraint k join rel c on c.oid = k.conrelid
  union all
  select 'indexes', pg_get_indexdef(x.indexrelid)
  from pg_index x join rel c on c.oid = x.indrelid
  union all
  select 'functions', p.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' || md5(pg_get_functiondef(p.oid))
  from fn p where p.prokind in ('f','p')
  union all
  select 'views', c.nspname || '.' || c.relname || ':' || coalesce(array_to_string(c.reloptions, ','), '') || ':' || md5(pg_get_viewdef(c.oid))
  from rel c where c.relkind = 'v'
  union all
  select 'triggers', pg_get_triggerdef(t.oid) || ':' || t.tgenabled::text
  from pg_trigger t join rel c on c.oid = t.tgrelid where not t.tgisinternal
  union all
  select 'rls', c.nspname || '.' || c.relname || ':' || c.relrowsecurity::text || ':' || c.relforcerowsecurity::text
  from rel c
  union all
  select 'policies', pc.oid::regclass::text || '.' || p.polname || ':' || p.polcmd::text || ':' || p.polpermissive::text || ':' ||
         (select string_agg(e, ',' order by e) from (select case when r = 0 then 'public' else pg_get_userbyid(r)::text end e from unnest(p.polroles) r) s) || ':' ||
         coalesce(pg_get_expr(p.polqual, p.polrelid), '') || ':' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '')
  from pg_policy p join pg_class pc on pc.oid = p.polrelid join pg_namespace pn on pn.oid = pc.relnamespace
  where pn.nspname in ('public','private','archive','archive_private') or pc.oid = 'storage.objects'::regclass
  union all
  select 'acl_schemas', n.nspname || ':' || coalesce((select string_agg(e, ',' order by e) from (select case when x.grantee = 0 then 'PUBLIC' else pg_get_userbyid(x.grantee)::text end || '=' || x.privilege_type || '/' || pg_get_userbyid(x.grantor) e from aclexplode(coalesce(ns.nspacl, acldefault('n', ns.nspowner))) x) s), 'none')
  from app n join pg_namespace ns on ns.oid = n.oid
  union all
  select 'acl_relations', c.nspname || '.' || c.relname || ':' || coalesce((select string_agg(e, ',' order by e) from (select case when x.grantee = 0 then 'PUBLIC' else pg_get_userbyid(x.grantee)::text end || '=' || x.privilege_type || '/' || pg_get_userbyid(x.grantor) e from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x) s), 'none')
  from rel c
  union all
  select 'acl_functions', p.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' || coalesce((select string_agg(e, ',' order by e) from (select case when x.grantee = 0 then 'PUBLIC' else pg_get_userbyid(x.grantee)::text end || '=' || x.privilege_type || '/' || pg_get_userbyid(x.grantor) e from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x) s), 'none')
  from fn p
  union all
  select 'acl_defaults', d.defaclrole::regrole::text || ':' || n.nspname || ':' || d.defaclobjtype::text || ':' || coalesce((select string_agg(e, ',' order by e) from (select case when x.grantee = 0 then 'PUBLIC' else pg_get_userbyid(x.grantee)::text end || '=' || x.privilege_type || '/' || pg_get_userbyid(x.grantor) e from aclexplode(d.defaclacl) x) s), 'none')
  from pg_default_acl d join app n on n.oid = d.defaclnamespace
  union all
  select 'comments', d.classoid::regclass::text || ':' || coalesce(c.nspname || '.' || c.relname, p.nspname || '.' || p.proname, d.objoid::text)
         || ':' || coalesce((select a.attname::text from pg_attribute a where a.attrelid = d.objoid and a.attnum = d.objsubid and d.objsubid > 0), '-') || ':' || md5(d.description)
  from pg_description d
  left join rel c on d.classoid = 'pg_class'::regclass and c.oid = d.objoid
  left join fn p on d.classoid = 'pg_proc'::regclass and p.oid = d.objoid
  where c.oid is not null or p.oid is not null
  union all
  select 'buckets', b.id || ':' || b.public::text || ':' || coalesce(b.file_size_limit::text, '') || ':' || coalesce(b.allowed_mime_types::text, '')
  from storage.buckets b
  union all
  select 'event_triggers', e.evtname || ':' || e.evtevent || ':' || e.evtfoid::regproc::text || ':' || coalesce(e.evttags::text, '') || ':' || e.evtenabled::text
  from pg_event_trigger e join pg_proc p on p.oid = e.evtfoid join app n on n.oid = p.pronamespace
  union all
  select 'publication', pubname || ':' || schemaname || '.' || tablename
  from pg_publication_tables where pubname = 'supabase_realtime'
)
select cat, count(*) n, md5(string_agg(item, E'\n' order by item)) hash
from items group by cat order by cat;
