/**
 * The internal route of a project's public pages. proxy.ts rewrites
 * `{company}.xploresft.com/{project}/…` to `/{company}/{project}/…`, and that
 * internal path is what revalidatePath needs (Phase 6, L6).
 */
export function publicProjectPath(companySlug: string, projectSlug: string): string {
  if (!companySlug || !projectSlug) throw new Error('publicProjectPath needs both slugs');
  return `/${companySlug}/${projectSlug}`;
}
