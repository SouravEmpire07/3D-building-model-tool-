-- Managed office, Phase 4 migration D: private storage for lease documents.
-- Plan: docs/superpowers/plans/2026-11-24-phase-4-units-leases.md (Task 2); design E3.
--
-- The shared `documents` bucket lets every member of a company read every file under
-- its folder (viewers included), which would break decision 13. Lease documents get
-- their own private bucket whose policies allow ONLY editors and above of the project
-- named in the path: {companyId}/{projectId}/{leaseId}/{file}. The caller's own
-- session signs uploads and downloads; the service-role key is never needed.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lease-documents', 'lease-documents', false, 52428800,
        array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- The project id when the path is {company}/{project}/… with valid ids AND that project
-- belongs to that company (as the caller can see it); otherwise null.
create or replace function private.lease_doc_project(p_name text)
returns uuid
language plpgsql
stable
security invoker
set search_path to 'public', 'private', 'pg_temp'
as $function$
declare
  v_co text := split_part(p_name, '/', 1);
  v_pr text := split_part(p_name, '/', 2);
  v_id uuid;
begin
  if v_co !~ '^[0-9a-fA-F-]{36}$' or v_pr !~ '^[0-9a-fA-F-]{36}$' then
    return null;
  end if;
  select id into v_id from projects where id = v_pr::uuid and company_id = v_co::uuid;
  return v_id;
end $function$;

revoke all on function private.lease_doc_project(text) from public, anon;
grant execute on function private.lease_doc_project(text) to authenticated, service_role;

drop policy if exists lease_docs_select on storage.objects;
drop policy if exists lease_docs_insert on storage.objects;
drop policy if exists lease_docs_delete on storage.objects;

create policy lease_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'lease-documents' and private.can_write_project(private.lease_doc_project(name)));
create policy lease_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'lease-documents' and private.can_write_project(private.lease_doc_project(name)));
create policy lease_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'lease-documents' and private.can_write_project(private.lease_doc_project(name)));
