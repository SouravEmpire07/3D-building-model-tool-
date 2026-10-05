import { ImageResponse } from 'next/og';
import type { NextRequest } from 'next/server';
import { createStaticClient } from '@/lib/supabase/server';
import { getCompany } from '@/lib/company';
import { locationLabel, projectKindLabel, tenantSeoFor } from '@/lib/seo/site';
import type { Unit } from '@/types/db';

/**
 * Tenant OG social-share cards.
 *
 * Served from /api on purpose. The file-convention `opengraph-image.tsx` CANNOT
 * be used anywhere in the public tree: Next builds that file's URL from the
 * internal `/[company]/...` path, and the tenant proxy then prefixes it again,
 * so the published og:image 404s. proxy.ts's matcher skips /api, so this URL
 * survives untouched on every tenant host.
 *
 *   /api/og?c=<company slug>            → company card
 *   /api/og?c=<company slug>&p=<slug>   → project card
 *
 * SATORI TRAP (cost an hour, don't undo it): do NOT wrap a card's children in a
 * React fragment. Satori renders a fragment as an anonymous box with the
 * default `flex-direction: row`, so the three stacked blocks below laid
 * themselves out side by side and overflowed the frame — while the root's own
 * `flexDirection: 'column'` looked like it was being ignored. Every element is
 * explicit here, and every one declares `display: flex`: Satori has no block
 * layout at all.
 */
export const runtime = 'nodejs';
export const revalidate = 300;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const INK = '#141a22';
const CYAN = '#9fe3ea';

const root: React.CSSProperties = {
  width: size.width,
  height: size.height,
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'space-between',
  backgroundColor: INK,
  backgroundImage: `linear-gradient(135deg, ${INK} 0%, #0b1b24 55%, #0d3b43 100%)`,
  padding: '72px 80px',
  color: '#f5f7fa',
  fontFamily: 'sans-serif',
};

const eyebrow: React.CSSProperties = {
  display: 'flex',
  fontSize: 27,
  letterSpacing: 4,
  textTransform: 'uppercase',
  opacity: 0.8,
};

const middle: React.CSSProperties = { display: 'flex', flexDirection: 'column' };
const footerLine: React.CSSProperties = { display: 'flex', fontSize: 27, color: CYAN, opacity: 0.9 };

/** ImageResponse's default font has no ₹ glyph — "Rs" instead of a tofu box. */
function money(value: number): string {
  if (value >= 1e7) return `Rs ${(value / 1e7).toFixed(2)} Cr`;
  if (value >= 1e5) return `Rs ${(value / 1e5).toFixed(1)} L`;
  return `Rs ${Math.round(value).toLocaleString('en-IN')}`;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const companySlug = searchParams.get('c') ?? '';
  const projectSlug = searchParams.get('p') ?? '';

  const company = companySlug ? await getCompany(companySlug) : null;
  const tenant = company ? tenantSeoFor(company) : null;
  const legalName = tenant?.legalName ?? 'BookSFT';
  const where = tenant ? locationLabel(tenant.location) : '';

  // ── Project card ─────────────────────────────────────────────────────────
  if (projectSlug && company) {
    let name = tenant?.name ?? legalName;
    let kind = '';
    let available = 0;
    let minPrice: number | null = null;
    try {
      const db = createStaticClient();
      const { data: project } = await db
        .from('projects')
        .select('id,name,kind')
        .eq('company_id', company.id)
        .eq('slug', projectSlug)
        .eq('is_published', true)
        .maybeSingle();
      if (project) {
        name = project.name;
        kind = projectKindLabel(project.kind);
        const { data: units } = await db
          .from('units')
          .select('status,total_price')
          .eq('project_id', project.id)
          .limit(5000);
        for (const u of (units as Pick<Unit, 'status' | 'total_price'>[] | null) ?? []) {
          if (u.status === 'available') available++;
          const price = Number(u.total_price) || 0;
          if (price > 0 && (minPrice === null || price < minPrice)) minPrice = price;
        }
      }
    } catch {
      // Brand-only card rather than a broken image if the read fails.
    }

    const footer = [
      minPrice !== null ? `From ${money(minPrice)}` : null,
      available > 0 ? `${available} available` : null,
      legalName,
    ]
      .filter(Boolean)
      .join('   ·   ');

    return new ImageResponse(
      (
        <div style={root}>
          <div style={eyebrow}>{legalName}</div>
          <div style={middle}>
            <div style={{ display: 'flex', fontSize: name.length > 26 ? 66 : 90, fontWeight: 700, lineHeight: 1.05 }}>
              {name}
            </div>
            <div style={{ display: 'flex', fontSize: 34, marginTop: 18, opacity: 0.9 }}>
              {[kind, where].filter(Boolean).join(' · ')}
            </div>
          </div>
          <div style={footerLine}>{footer}</div>
        </div>
      ),
      size,
    );
  }

  // ── Company card ─────────────────────────────────────────────────────────
  return new ImageResponse(
    (
      <div style={root}>
        <div style={eyebrow}>{where || 'Live inventory'}</div>
        <div style={middle}>
          <div style={{ display: 'flex', fontSize: legalName.length > 24 ? 64 : 86, fontWeight: 700, lineHeight: 1.05 }}>
            {legalName}
          </div>
          <div style={{ display: 'flex', fontSize: 33, marginTop: 18, opacity: 0.9 }}>
            {tenant?.tagline ?? 'Live property inventory'}
          </div>
        </div>
        <div style={footerLine}>Every unit, its price and its status — live</div>
      </div>
    ),
    size,
  );
}
