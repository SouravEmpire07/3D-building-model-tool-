import Link from 'next/link'
import NotFoundMarker from '@/components/NotFoundMarker'

// Branded 404. Design intent taken from 404.md, but implemented in the project's
// vanilla/inline-style approach — NOT the shadcn/Radix/lucide stack that file
// suggests (banned by CLAUDE.md "No Shadcn/Radix/MUI/component libraries").
//
// Lives at app/ (above the (public) route group) so notFound() and unmatched URLs
// render here; NotFoundMarker tells EntryPopup not to open on 404s.
export default function NotFound() {
  return (
    <div
      style={{
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        padding: 24,
        textAlign: 'center',
        background: 'var(--surface, #fbfaf8)',
        color: 'var(--ink, #161310)',
      }}
    >
      <NotFoundMarker />

      <p
        style={{
          fontFamily: 'var(--font-display)',
          fontWeight: 800,
          fontSize: 'clamp(96px, 22vw, 200px)',
          lineHeight: 0.9,
          margin: 0,
          color: 'var(--forest-deep, #14341f)',
          // Soft bottom fade, mirroring the mask in the reference design.
          WebkitMaskImage: 'linear-gradient(to bottom, #000 35%, transparent 92%)',
          maskImage: 'linear-gradient(to bottom, #000 35%, transparent 92%)',
        }}
      >
        404
      </p>

      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          fontWeight: 300,
          color: 'var(--n-500, #6b6b6b)',
          maxWidth: 420,
          margin: '-6px 0 0',
          lineHeight: 1.5,
        }}
      >
        The page you&apos;re looking for might have been moved or doesn&apos;t exist.
      </p>

      <Link
        href="/"
        style={{
          marginTop: 18,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 10,
          padding: '12px 26px',
          background: 'var(--forest-deep, #14341f)',
          color: '#fff',
          borderRadius: 4,
          fontFamily: 'var(--font-display)',
          fontWeight: 700,
          fontSize: 16,
          textTransform: 'uppercase',
          letterSpacing: '0.04em',
          textDecoration: 'none',
        }}
      >
        {/* Xploresft mark (same as the favicon). Rendered as a background so Next
            doesn't inject a site-wide <link rel=preload> for the 404 boundary's
            image (it ships with every page's payload → "preloaded but not used"
            console warning on all pages). */}
        <span
          aria-hidden
          style={{
            height: 22, width: 22, borderRadius: 4, display: 'block',
            backgroundImage: 'url(/xplore-icon.png)', backgroundSize: 'cover', backgroundPosition: 'center',
          }}
        />
        Xplore
      </Link>
    </div>
  )
}
