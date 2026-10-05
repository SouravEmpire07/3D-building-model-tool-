import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompany } from '@/lib/company';
import { getProjectBySlug, getProjectDocuments } from '@/lib/queries';
import { tenantSeoFor } from '@/lib/seo/site';
import { buildMetadata, notFoundMetadata } from '@/lib/seo/metadata';
import DocumentList, { projectDocumentItems } from '@/components/unit/DocumentList';
import ProjectNav from '@/components/public/ProjectNav';
import PublicShell from '@/components/public/PublicShell';

export const revalidate = 300;

// On a param'd route `revalidate` alone is silently ignored — without
// generateStaticParams the route renders dynamically on every request.
export function generateStaticParams() {
  return [];
}

export async function generateMetadata(
  { params }: { params: Promise<{ company: string; project: string }> },
): Promise<Metadata> {
  const { company: companySlug, project: projectSlug } = await params;
  const company = await getCompany(companySlug);
  if (!company) return notFoundMetadata();
  const project = await getProjectBySlug(createStaticClient(), company.id, projectSlug);
  if (!project) return notFoundMetadata();

  const tenant = tenantSeoFor(company);
  return buildMetadata(tenant, {
    title: `Documents — ${project.name}`,
    description: `Approvals, brochure and legal papers for ${project.name}${
      project.rera_number ? `, RERA ${project.rera_number}` : ''
    }.`,
    path: `/${project.slug}/documents`,
    ogProject: project.slug,
  });
}

export default async function ProjectDocumentsPage({
  params,
}: {
  params: Promise<{ company: string; project: string }>;
}) {
  const { company: companySlug, project: projectSlug } = await params;
  const db = createStaticClient();

  const company = await getCompany(companySlug);
  if (!company) notFound();

  const project = await getProjectBySlug(db, company.id, projectSlug);
  if (!project) notFound();

  // project_documents has an anon read policy gated on project_is_public(),
  // same as the projects row itself — nothing further to check here.
  const documents = await getProjectDocuments(db, project.id);
  const items = projectDocumentItems(documents);

  return (
    <PublicShell company={company}>
    <main className="mx-auto w-full max-w-3xl px-6 py-10">
      <ProjectNav
        projectSlug={project.slug}
        projectName={project.name}
        mapEnabled={project.map_view_enabled}
        current="documents"
      />

      <header className="border-b-2 border-[color:var(--color-ink)] pb-5">
        <p className="hd">Documents</p>
        <h1 className="mt-1.5 text-3xl font-bold leading-none tracking-tight">{project.name}</h1>
      </header>

      <section className="mt-8">
        {items.length === 0 ? (
          <p className="text-[14px] text-[color:var(--color-muted)]">
            No documents have been published for this project yet. Ask the sales team and
            they&rsquo;ll send them across.
          </p>
        ) : (
          <DocumentList documents={items} />
        )}
      </section>

      {project.brochure_url && (
        <section className="mt-8">
          <a
            href={project.brochure_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-ghost"
          >
            Download brochure
          </a>
        </section>
      )}

      {project.rera_number && (
        <p className="mono mt-10 border-t border-[color:var(--color-line-soft)] pt-4 text-[10.5px] leading-relaxed text-[color:var(--color-muted)]">
          RERA {project.rera_number}
        </p>
      )}
    </main>
    </PublicShell>
  );
}
