/**
 * Passwords.
 *
 * The app sends NO email (there is no SMTP and none is coming), so there is no
 * self-service recovery: a super admin sets a member's password and reads it
 * out to them. Everything here exists to make that hand-over survivable —
 * a password a human can dictate without the reader and the typist disagreeing
 * about a glyph, and a floor on what they may replace it with.
 *
 * The other half of the hand-over is `members.must_change_password`, which is
 * re-armed on every such reset so a password a third party has seen is good
 * for exactly one sign-in. proxy.ts is what enforces it.
 *
 * Randomness comes from the WebCrypto global rather than `node:crypto`, so
 * this module stays importable from any runtime.
 */

/**
 * No 0/O, no 1/l/I, no 5/S, no 2/Z, no 8/B: the pairs that get misheard or
 * mistyped when one person reads a password aloud to another. 48 symbols ≈
 * 5.6 bits each; 16 of them ≈ 89 bits, far past anything worth brute forcing.
 */
const ALPHABET = 'ACDEFGHJKLMNPQRTUVWXY' + 'acdefghijkmnpqrstuvwxy' + '34679';

const GROUPS = 4;
const GROUP_LEN = 4;

/**
 * A one-time password to hand over. Grouped with hyphens because an unbroken
 * 16-character run is what makes people mis-dictate; the hyphens are part of
 * the password and are typed.
 *
 * Bytes at or above the largest multiple of the alphabet length are thrown
 * away rather than folded in with `%`, which would make the first few symbols
 * measurably likelier than the rest.
 */
export function generatePassword(): string {
  const out: string[] = [];
  const ceiling = 256 - (256 % ALPHABET.length);
  const buf = new Uint8Array(64);
  let i = buf.length;

  while (out.length < GROUPS * GROUP_LEN) {
    if (i >= buf.length) { crypto.getRandomValues(buf); i = 0; }
    const byte = buf[i++];
    if (byte < ceiling) out.push(ALPHABET[byte % ALPHABET.length]);
  }

  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g += 1) {
    groups.push(out.slice(g * GROUP_LEN, (g + 1) * GROUP_LEN).join(''));
  }
  return groups.join('-');
}

/** Minimum for a password a member chooses. Enforced server-side, never only in the form. */
export const PASSWORD_MIN = 10;

/** Server-side validation for a member-chosen password. Returns an error message, or null. */
export function passwordProblem(password: string): string | null {
  if (!password.trim()) return 'Enter a password.';
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > 200) return 'That password is too long.';
  return null;
}
