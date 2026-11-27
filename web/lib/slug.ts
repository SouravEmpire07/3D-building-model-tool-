/**
 * A project address segment from free text: lowercase, runs of anything that is
 * not a-z/0-9 become one hyphen, at most 60 characters (projects_slug_format).
 */
// Trim AFTER the cut, or a name landing exactly on the limit keeps the hyphen
// the cut created: "…whitefield-phase-".
export function slugify(v: string): string {
  return v.toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/**
 * The address field WHILE someone types: the same clean-up as `slugify`, but a
 * hyphen at the end is kept. Running `slugify` on every keystroke stripped the
 * hyphen the moment it was typed, so "demo-office" could never be typed — it
 * became "demooffice". Always pass the result through `slugify` before saving.
 */
export function slugTyping(v: string): string {
  return v.toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 60);
}
