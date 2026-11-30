import type { NextConfig } from 'next';

const isProd = process.env.NODE_ENV === 'production';

/**
 * Content-Security-Policy.
 *
 * Every origin below was derived from v2's own source, not copied from v1.
 * The file that needs it is named on each line — if one of those callers is
 * ever deleted, delete the origin with it.
 *
 * Two deliberate relaxations, so a future reader does not have to guess:
 *
 *  1. `style-src 'unsafe-inline'` — REQUIRED. Tailwind v4 ships a linked
 *     stylesheet, but the app sets inline `style` attributes all over
 *     (SitePlanViewer transforms, status colours, GeoTagModal's coordinate
 *     box, marketing logos). Inline style ATTRIBUTES are governed by
 *     style-src, so without this every one of them is dropped.
 *
 *  2. `script-src 'unsafe-inline'` — REQUIRED, and it is the weakest part of
 *     this policy. Next's App Router streams the RSC payload through inline
 *     `<script>self.__next_f.push(...)</script>` tags in the HTML (6 of them
 *     on the landing page today). With `script-src 'self'` alone the browser
 *     drops them, nothing hydrates, and every client component on the site is
 *     dead — in production only. The only real fix is a per-request nonce set
 *     from `proxy.ts`, which Next then stamps onto its own inline scripts —
 *     but a nonce is unique per request, so it forces EVERY route to render
 *     dynamically, which contradicts the static-public-route rule this app is
 *     built on. If that trade is ever taken, do it deliberately, not as a
 *     side effect. `object-src 'none'` + `base-uri 'self'` + `form-action
 *     'self'` are kept precisely because they are the directives that still
 *     bite an injected-script attacker once 'unsafe-inline' is granted.
 *
 * Enforced in PRODUCTION ONLY: the dev server needs `unsafe-eval` and its own
 * inline HMR bootstrap, which must never be granted to real users.
 */
const csp = [
  "default-src 'self'",

  // challenges.cloudflare.com: the Turnstile api.js loader injected by
  // components/forms/Turnstile.tsx (used by components/marketing/LeadForm.tsx).
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",

  // fonts.googleapis.com: the IBM Plex stylesheet <link> in app/layout.tsx.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  // fonts.gstatic.com: the font files that stylesheet pulls.
  "font-src 'self' data: https://fonts.gstatic.com",

  // https: (not a host list) because admin-supplied artwork is not confined to
  // one origin: landmarks.image_url / custom_icon_url render through a raw
  // <img> in components/map/NearbyPanel.tsx and may point anywhere. Supabase
  // storage art (site plans, hero, unit gallery, floor plans) is covered by the
  // same token; next/image output is same-origin. blob: is MapLibre's decoded
  // tile imagery and FileUpload's local preview; data: is inline SVG/markers.
  "img-src 'self' data: blob: https:",

  // No <video>/<audio> in v2 today; the `media` bucket could hold one tomorrow.
  "media-src 'self' blob: data: https://*.supabase.co",

  // https://*.supabase.co  — REST/auth/storage reads and the direct browser PUT
  //                          to the signed upload URL (lib/supabase/*,
  //                          app/api/storage/upload-url).
  // wss://*.supabase.co    — Realtime. SEPARATE from the https origin and easy
  //                          to forget: components/site-plan/SitePlanViewer.tsx
  //                          subscribes to postgres_changes on `plan-<id>`.
  // api.maptiler.com       — raster basemap tiles (components/map/ProjectMap.tsx,
  //                          components/admin/GeoTagModal.tsx) and the
  //                          streets-v2 style.json plus the glyphs/sprite/tiles
  //                          it references (components/admin/LandmarkPicker.tsx).
  // *.maptiler.com         — belt and braces for style-referenced CDN hosts.
  // router.project-osrm.org— landmark driving distances/routes
  //                          (lib/map/landmark-routing.ts, which says so itself).
  // tiles.openfreemap.org  — the free street map under the office View in Map
  //                          page: style, vector tiles, glyphs, sprites and
  //                          shaded relief all come from this one host
  //                          (components/office/map/parallel-map.ts).
  // challenges.cloudflare.com — Turnstile's own verification XHRs.
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.maptiler.com https://*.maptiler.com https://router.project-osrm.org https://tiles.openfreemap.org https://challenges.cloudflare.com",

  // The app embeds no iframes of its own; Turnstile renders one.
  "frame-src 'self' https://challenges.cloudflare.com",

  // MapLibre GL builds its tile worker from a Blob URL
  // (`new Worker(URL.createObjectURL(new Blob([workerBundleString])))`), so
  // blob: is mandatory. child-src repeats it for browsers that predate
  // worker-src and fall back to child-src.
  "worker-src 'self' blob:",
  "child-src 'self' blob:",

  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join('; ');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Nothing uses geolocation today; `(self)` leaves room for a map "locate me"
  // control without a second silent production-only failure.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self), browsing-topics=()' },
  // HSTS and CSP are production-only: HSTS on http://localhost would pin the
  // dev host to https forever, and the CSP above omits the `unsafe-eval` the
  // dev HMR runtime needs.
  ...(isProd
    ? [
        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
        { key: 'Content-Security-Policy', value: csp },
      ]
    : []),
];

const nextConfig: NextConfig = {
  /**
   * This app is multi-tenant by subdomain, so local development happens on
   * hosts like `nava.localhost:3000` and `acme.admin.localhost:3000` rather
   * than on `localhost`. Next 15.2+ blocks dev resources requested from a
   * different origin than the one the dev server was started on, which breaks
   * HMR *and* hydration on every tenant host — pages render but are dead.
   *
   * Dev-only; production is unaffected.
   */
  // A wildcard spans ONE label, so both depths are listed:
  //   nava.localhost           → tenant public site
  //   nava.admin.localhost     → that tenant's admin
  allowedDevOrigins: ['localhost', '127.0.0.1', '*.localhost', '*.*.localhost'],

  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
  },

  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

export default nextConfig;
