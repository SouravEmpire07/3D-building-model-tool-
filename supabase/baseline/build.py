"""Assemble the baseline migration from rows produced by generate.sql.
Usage: python -I build.py <rows.json> <out.sql> <yyyy-mm-dd>"""
import json, sys
rows = {r['sec']: r for r in json.load(open(sys.argv[1], encoding='utf-8'))}
titles = {
    1: 'Schemas', 2: 'Enum types', 3: 'Tables (columns, defaults, not null)',
    4: 'Functions', 5: 'Primary key, unique and check constraints', 6: 'Foreign keys',
    7: 'Indexes', 8: 'Views', 9: 'Triggers', 10: 'Row-level security switches',
    11: 'Policies (app schemas + storage.objects)', 12: 'Privileges (exact; defaults revoked first)',
    13: 'Comments', 14: 'Storage buckets (configuration only)', 15: 'Event triggers',
}
out = [
    '-- ============================================================================',
    f'-- BASELINE — live schema of Supabase project etwzcmtqprtoczxdkxga, {sys.argv[3]}.',
    '-- Generated from the live catalog by supabase/baseline/generate.sql (build.py).',
    '-- It replaces the earlier history, kept in migrations/_pre_baseline/ for reference.',
    '-- Scope: schemas public, private, archive, archive_private; storage.objects',
    '-- policies; storage.buckets rows; the ensure_rls event trigger. No table data.',
    '-- The live database already has all of this: it is recorded as applied there,',
    '-- never re-run. It exists so a fresh database (branch, local) matches live.',
    '-- ============================================================================',
    '',
    "select pg_catalog.set_config('search_path', '', false);",
    'set check_function_bodies = off;',
    '',
    'create extension if not exists "pgcrypto" with schema extensions;',
    'create extension if not exists "uuid-ossp" with schema extensions;',
    'create extension if not exists "pg_stat_statements" with schema extensions;',
]
for sec in sorted(rows):
    r = rows[sec]
    out += ['', f'-- ── {sec:02d}. {titles[sec]} ({r["n"]}) ' + '─' * 20, '', r['ddl']]
out += ['', 'reset check_function_bodies;', "select pg_catalog.set_config('search_path', '\"$user\", public, extensions', false);", '']
open(sys.argv[2], 'w', encoding='utf-8', newline='\n').write('\n'.join(out))
print('wrote', sys.argv[2])
