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
