import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { getCompanyLogos } from '@/lib/company'

// ISR: project docs/media change rarely — cache and refresh per minute.
export const revalidate = 60

export function generateStaticParams() {
  return []
}

interface Params {
  slug: string
}

const SECTIONS: { key: string; title: string }[] = [
  { key: 'legal', title: 'Legal & Approvals' },
  { key: 'layout', title: 'Plot & Layout' },
  { key: 'brochure', title: 'Brochures & Pricing' },
  { key: 'media', title: 'Walkthroughs & Media' },
]

const KIND_PATHS: Record<string, string> = {
  pdf: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  video: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M10 9l5 3-5 3z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
}

function KindIcon({ kind }: { kind: string }) {
  return (
    <svg
      width="20" height="20" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: KIND_PATHS[kind] ?? KIND_PATHS.link }}
    />
  )
}

export default async function ProjectDocumentsPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const supabase = createStaticClient()

  const [{ data: project }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, slug')
      .eq('slug', slug)
      .eq('is_published', true)
      .single(),
    getCompanyLogos(),
  ])

  if (!project) notFound()

  const { data: docs } = await supabase
    .from('project_documents')
    .select('id, category, kind, title, meta, file_url, display_order')
    .eq('project_id', project.id)
    .order('display_order', { ascending: true })

  const allDocs = docs ?? []
  const sections = SECTIONS.map((s) => ({
    ...s,
    items: allDocs.filter((d) => d.category === s.key),
  })).filter((s) => s.items.length > 0)

  return (
    <div style={{ minHeight: '100vh', background: 'var(--paper)' }}>
      {/* Top bar */}
      <header
        style={{
          position: 'sticky', top: 0, zIndex: 10,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 24px', background: 'color-mix(in srgb, var(--surface) 94%, transparent)',
          backdropFilter: 'blur(8px)', borderBottom: '1px solid var(--n-100)',
        }}
      >
        <Link href={`/project/${slug}/plan`} style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
          <Image src={logos.logoDark} alt="Logo" height={26} width={66} style={{ height: 26, width: 'auto' }} unoptimized />
        </Link>
        <Link
          href={`/project/${slug}/plan`}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 7, padding: '8px 14px',
            border: '1px solid var(--n-200)', borderRadius: 8, background: 'var(--surface)',
            color: 'var(--ink)', fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, textDecoration: 'none',
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M15 19l-7-7 7-7" /></svg>
          Back to plan
        </Link>
      </header>

      <div style={{ maxWidth: 1040, margin: '0 auto', padding: '40px 24px 80px' }}>
        <div style={{ marginBottom: 40 }}>
          <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--indian-red)', fontWeight: 700 }}>
            {project.name}
          </div>
          <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'clamp(32px,6vw,52px)', textTransform: 'uppercase', lineHeight: 1, margin: '8px 0 12px', color: 'var(--ink)' }}>
            Documents &amp; Media
          </h1>
          <p style={{ fontFamily: 'var(--font-body)', fontSize: 15, color: 'var(--n-500)', maxWidth: '60ch', lineHeight: 1.6, margin: 0 }}>
            Everything you need to evaluate the project — approvals, plot schedules, brochures and walkthroughs.
            Tap any item to preview or download.
          </p>
        </div>

        {sections.length === 0 ? (
          <p style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--n-400)' }}>
            No documents have been published for this project yet.
          </p>
        ) : (
          sections.map((section) => (
            <section key={section.key} style={{ marginBottom: 40 }}>
              <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 20, textTransform: 'uppercase', color: 'var(--ink)', marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
                {section.title}
                <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500, color: 'var(--n-400)' }}>{section.items.length}</span>
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14 }}>
                {section.items.map((d) => (
                  <div
                    key={d.id}
                    style={{
                      background: 'var(--surface)', border: '1px solid var(--n-100)', borderRadius: 12,
                      padding: 18, display: 'flex', flexDirection: 'column', gap: 16,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                      <div style={{ width: 42, height: 42, flexShrink: 0, borderRadius: 10, background: 'var(--n-50)', color: 'var(--forest-deep)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <KindIcon kind={d.kind} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.3 }}>{d.title}</div>
                        {d.meta && <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--n-400)', marginTop: 3 }}>{d.meta}</div>}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <a
                        href={d.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          flex: 1, textAlign: 'center', padding: '8px 10px', borderRadius: 6,
                          border: '1px solid var(--n-200)', background: 'var(--surface)', color: 'var(--ink)',
                          fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500, textDecoration: 'none',
                        }}
                      >
                        Preview
                      </a>
                      <a
                        href={d.file_url}
                        download
                        style={{
                          flex: 1, textAlign: 'center', padding: '8px 10px', borderRadius: 6,
                          border: 'none', background: 'var(--forest-deep)', color: '#fff',
                          fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500, textDecoration: 'none',
                        }}
                      >
                        Download
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </div>
  )
}
