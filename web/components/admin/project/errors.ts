/**
 * Database refusals, in the words the person in front of the screen needs.
 *
 * Two of them are not faults and must never read like one:
 *
 *  · 42501 is RLS or the viewer guard. `private.units_guard_viewer()` is an
 *    ALLOWLIST — a viewer may change `status` and nothing else, checked field
 *    by field — so a viewer who reaches a control they should not have gets a
 *    raw Postgres string unless it is translated here.
 *  · The publish limit is a commercial state. The trigger already raises a
 *    sentence that names the cap and the count, so it is passed through as
 *    written rather than reworded into something vaguer.
 *
 * Everything else falls through unchanged: a message we did not anticipate is
 * more useful on screen than a polite sentence that hides it.
 */
export function sayError(err: { message?: string; code?: string } | null | undefined): string {
  const msg = err?.message ?? '';
  if (/limit reached/i.test(msg)) return msg;
  if (/viewer role may only change unit status/i.test(msg)) {
    return 'Your role can only change unit status.';
  }
  if (err?.code === '42501' || /row-level security/i.test(msg)) {
    return 'Your role cannot change this. Ask the company owner for editor access.';
  }
  if (err?.code === '23505') return 'Something with that name or address already exists here.';
  return msg || 'That did not save.';
}
