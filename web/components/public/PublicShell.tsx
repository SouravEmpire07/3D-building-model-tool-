import { listPublicProjects } from '@/lib/company';
import { addressLine, locationLabel, tenantSeoFor } from '@/lib/seo/site';
import SiteHeader from './SiteHeader';
import SiteFooter from './SiteFooter';
import type { Company } from '@/types/db';

/**
 * Header + footer around one public page.
 *
 * Deliberately NOT in `[company]/layout.tsx`. The layout also wraps the two
 * full-bleed immersive surfaces — `/{project}/plan` and `/{project}/map` — which
 * size themselves to 100dvh and own every pixel; a sticky header there both
 * overflows them and covers their own floating controls. A layout cannot see
 * the pathname, and gating on `usePathname()` in a client component does not
 * work: the chrome still renders in the server HTML (verified — it appeared on
 * /plan), so the immersive routes would flash a header on every load.
 *
 * Opting IN per page is therefore the only deterministic split, and it costs no
 * client JavaScript. The subscription gate stays in the layout, where it must
 * cover every route including the two immersive ones.
 *
 * Server Component. `listPublicProjects` is React-cached, so several pages in
 * one request share the query.
 */
export default async function PublicShell({
  company,
  children,
}: {
  company: Company;
  children: React.ReactNode;
}) {
  const tenant = tenantSeoFor(company);
  const projects = await listPublicProjects(company.id);

  return (
    <div className="flex min-h-dvh flex-col [&>main]:grow">
      <SiteHeader
        name={company.name}
        logoUrl={company.logo_url}
        locality={locationLabel(tenant.location)}
        projects={projects}
      />
      {children}
      <SiteFooter
        legalName={tenant.legalName}
        tagline={company.tagline ?? ''}
        address={addressLine(tenant.location)}
        projects={projects}
      />
    </div>
  );
}
