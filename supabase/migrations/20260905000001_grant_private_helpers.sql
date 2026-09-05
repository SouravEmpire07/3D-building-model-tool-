-- ═══════════════════════════════════════════════════════════════════════════
-- Let signed-in users actually reach their own RLS helpers.
--
-- The foundation migration revoked `private` from anon and authenticated,
-- which reads like good hygiene and is in fact a total outage: an RLS policy
-- expression is evaluated as the CALLING role, so every policy that calls
-- private.can_read_project() / can_write_project() failed with
--
--     ERROR: permission denied for schema private
--
-- Nothing authenticated could be read or written. Caught by running the admin's
-- exact insert path as the member rather than as the table owner.
--
-- This does NOT widen the API surface: PostgREST only serves the schemas listed
-- in pgrst.db_schemas (public, graphql_public, archive), and `private` is
-- deliberately not one of them. anon stays revoked — anon policies only ever
-- call public.company_is_active() and public.project_is_public().
-- ═══════════════════════════════════════════════════════════════════════════

grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;

alter default privileges in schema private
  grant execute on functions to authenticated;
