import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCompany, isCompanyActive } from '@/lib/company';
import { tenantSeoFor } from '@/lib/seo/site';
import PausedSite from '@/components/public/PausedSite';

/**
 * The tenant shell. Everything public lives under this layout — company
 * landing, project landing, /plan, /map, /documents and every unit page — so
 * this is the one place the subscription gate belongs. It covers the two
 * immersive routes too, which is why the gate is here and the visible header /
 * footer are not (see components/public/PublicShell.tsx).
 *
 * If a second public route group is ever added OUTSIDE this tree — v1 had one,
 * `/book`, and it silently escaped the gate for exactly this reason — it must
 * call isCompanyActive() itself. There is no such group today.
 */

export const revalidate = 300;
// On a param'd route `revalidate` alone is silently ignored — without
// generateStaticParams the whole subtree renders dynamically on every request.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata(
  { params }: { params: Promise<{ company: string }> },
): Promise<Metadata> {
  const { company: slug } = await params;
  const company = await getCompany(slug);
  if (!company) return { title: { absolute: 'Not found' } };

  const tenant = tenantSeoFor(company);
  return {
    // Absolute URLs are built by lib/seo/metadata.ts against the tenant origin;
    // metadataBase only backstops anything relative that slips through.
    metadataBase: new URL(tenant.origin),
    // Pages set a bare title; this appends the developer.
    title: { template: `%s · ${tenant.legalName}`, default: tenant.name },
    applicationName: tenant.legalName,
    authors: [{ name: tenant.legalName }],
    publisher: tenant.legalName,
    formatDetection: { telephone: true, address: false, email: false },
  };
}

export default async function CompanyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ company: string }>;
}) {
  const { company: slug } = await params;
  const company = await getCompany(slug);
  if (!company) notFound();

  // Subscription gate. FAIL-OPEN — see lib/company.ts. Only an explicit false
  // from the database replaces the site with the paused notice.
  if (!(await isCompanyActive(company.id))) {
    return <PausedSite companyName={company.name} />;
  }

  return <>{children}</>;
}
