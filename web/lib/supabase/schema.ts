/**
 * v1's tables now live in the `archive` Postgres schema — v2 owns `public`.
 *
 * The generated `Database` type still describes those tables under the `public`
 * key, and that remains accurate: the tables' shape did not change, only the
 * schema they sit in. Rather than regenerate and duplicate ~850 lines of types
 * for an app that is being retired, the runtime value is reconciled here, once.
 *
 * Every Supabase client in this app passes `db: { schema: V1_SCHEMA }`.
 */
export const V1_SCHEMA = 'archive' as unknown as 'public'
