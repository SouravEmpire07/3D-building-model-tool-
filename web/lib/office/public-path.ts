/**
 * The internal route of a project's public pages. proxy.ts rewrites
 * `{company}.xploresft.com/{project}/…` to `/{company}/{project}/…`, and that
 * internal path is what revalidatePath needs (Phase 6, L6).
 */
export function publicProjectPath(companySlug: string, projectSlug: string): string {
  if (!companySlug || !projectSlug) throw new Error('publicProjectPath needs both slugs');
  return `/${companySlug}/${projectSlug}`;
}

/**
 * The public pages that show office status and must be rebuilt after an office
 * edit. Exact page paths, not a 'layout' sweep: there is no layout at the
 * project segment, so a layout revalidation of `/{company}/{project}` matches
 * nothing. Office unit pages only redirect to /plan, so they never go stale.
 */
export function publicPagesToRebuild(companySlug: string, projectSlug: string): string[] {
  const base = publicProjectPath(companySlug, projectSlug);
  return [base, `${base}/plan`];
}
