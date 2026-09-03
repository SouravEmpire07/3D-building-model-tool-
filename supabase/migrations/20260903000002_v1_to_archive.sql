-- ═══════════════════════════════════════════════════════════════════════════
-- v1 → archive  (RECORD OF AN OPERATION ALREADY PERFORMED)
--
-- This is documentation, not a migration to re-run. It records how v1 was
-- moved out of `public` so v2 could claim those names, on 2026-09-03.
--
-- Why it is written down: the move is easy to get subtly wrong, and the two
-- non-obvious parts below are exactly the parts a future reader would miss.
-- ═══════════════════════════════════════════════════════════════════════════

-- 1 · Tables carry their grants, policies, triggers and owned sequences with
--     them. Enum TYPES and FUNCTIONS do not move with `alter table`, and had
--     to be relocated separately — v1 had 4 enums and 16 functions.
--
--       alter table public.<t>    set schema archive;
--       alter type  public.<enum> set schema archive;
--       alter function public.<f>(...)  set schema archive;
--       alter function private.<f>(...) set schema archive_private;

-- 2 · Two schemas, not one. v1's SECURITY DEFINER helpers lived in `private`
--     precisely so PostgREST could not reach them. Moving them into the
--     exposed `archive` schema would have turned each into a public RPC
--     endpoint — a real regression — so they went to `archive_private`,
--     which is granted to service_role only, exactly as `private` was.

-- 3 · Function BODIES are stored as text and re-parsed at call time, so every
--     `public.x` reference inside them had to be rewritten to `archive.x`.
--     This was safe to do mechanically because every v1 function pins
--     `search_path = ''` and fully qualifies its references — there was no
--     unqualified name relying on resolution order.

-- 4 · PostgREST must be told the schema exists, or the API 404s on it:
--
--       alter role authenticator
--         set pgrst.db_schemas = 'public, graphql_public, archive';
--       notify pgrst, 'reload config';
--       notify pgrst, 'reload schema';   -- config alone leaves a stale cache
--
--     NOTE: this is a role-level override. The durable place for it is the
--     Supabase dashboard under Settings → API → Exposed schemas. If the
--     platform ever rewrites the role config, v1 goes dark until it is set
--     there. See lib/supabase/schema.ts for the app side of this.

-- 5 · Result: `public` was left completely empty for v2, and v1 kept running.
