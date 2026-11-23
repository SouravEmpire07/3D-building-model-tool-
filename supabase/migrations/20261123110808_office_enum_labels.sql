-- Managed office, Migration 1 (docs/managed-office/05-database-schema.md).
-- A new enum label cannot be used in the transaction that adds it, so this
-- runs on its own, before the office tables. Labels cannot be removed later;
-- they do nothing while no row uses them.
alter type public.project_kind add value if not exists 'managed_office';
alter type public.floor_kind   add value if not exists 'office';
