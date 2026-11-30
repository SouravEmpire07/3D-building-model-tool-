---
id: modules/app-shell
type: module
title: App shell, global CSS, CSP and small utilities
summary: Root layout, global design tokens and shell CSS, root 404, favicon, next.config (CSP, headers, images), Vercel cron config, money/area formatters and the device fingerprint.
pattern: none
files: [web/app/layout.tsx, web/app/globals.css, web/app/icon.svg, web/app/not-found.tsx, web/next.config.ts, web/lib/format.ts, web/lib/device-id.ts, web/vercel.json]
used_by: [modules/platform-console, modules/admin-shell, modules/public-site, modules/marketing, modules/project-map, modules/admin-inventory, flows/subscription-lifecycle]
updated: 2026-12-01
---

# App shell, global CSS, CSP and small utilities

## Key files
- `app/layout.tsx` — `<html lang="en-IN">`, metadata title "BookSFT", preconnects and the IBM Plex
  Sans + Mono Google Fonts stylesheet (every route pays for it, including the console and the
  marketing site, which add their own fonts on top).
- `app/globals.css` (~920 lines) — `@import "tailwindcss"`; `@theme` tokens (`--color-paper`,
  `--color-ink`, accent teal `#0f7b8a`, massing greys, the five LOCKED status colours); shared
  unlayered primitives `.hd`, `.mono`, `.field`, `.btn`, `.btn-ghost`, `.btn-danger`, `.panel`;
  the unlayered `input, select, textarea, button { font: inherit; color: inherit }`; then the
  platform console layer (`.pl-shell`, `--pl-*`, in `@layer components`) and its UNLAYERED control
  re-assertions; then the company admin layer (`.ca-shell`, `--ca-*`, which also re-points
  `--color-*` locally) and its unlayered repairs. See CLAUDE.md "CSS layers" and "Two admin
  shells" — the order and layering are load-bearing.
- `app/not-found.tsx` — root 404, shown when the `[company]` layout calls `notFound()` for an
  unknown slug (and for the proxy's `/admin-not-available` rewrite). Names no tenant; links to
  `MARKETING_ORIGIN` and `/admin/login`.
- `app/icon.svg` — favicon (coal square, "B", rust dot).
- `next.config.ts` — security headers on every path: nosniff, `X-Frame-Options: SAMEORIGIN`,
  referrer policy, Permissions-Policy (`geolocation=(self)`); PRODUCTION ONLY: HSTS
  (`includeSubDomains`) and the CSP. CSP: `script-src 'self' 'unsafe-inline'
  challenges.cloudflare.com` (inline needed for RSC payload; a nonce would force every route
  dynamic), `style-src 'unsafe-inline'` + Google Fonts, `img-src https:` (admin artwork may be
  anywhere), `connect-src` Supabase https+wss, Maptiler, `router.project-osrm.org`, `tiles.openfreemap.org` (the office
  View in Map street map), Turnstile;
  `worker-src blob:` (MapLibre), `object-src 'none'`, `frame-ancestors 'self'`. Also
  `allowedDevOrigins` for `*.localhost` / `*.*.localhost` and `images.remotePatterns` for
  `*.supabase.co/storage/v1/object/public/**`.
- `web/vercel.json` — one cron: `/api/cron/lifecycle` at `30 3 * * *` (03:30 UTC daily).
- `lib/format.ts` — `inr()` (₹ L / Cr short form), `sqft()`, `rate()`.
- `lib/device-id.ts` — client-only SHA-256 fingerprint of UA, languages, hardware, screen,
  timezone, canvas and WebGL renderer. Only caller: marketing `LeadForm`.

## Invariants and gotchas
- Any new external origin must be added to the matching CSP list or it fails in production only.
  Dropping `router.project-osrm.org` silently kills landmark routing; dropping `tiles.openfreemap.org` blanks the
  office View in Map street map (the park model still draws).
- `lib/format.ts` `rate()` has no callers (dead export).
- `lib/device-id.ts`'s comment says the server combines the id with IP, phone and CAPTCHA; the
  server ignores it ([api-public](api-public.md)).
- The CSP comment's Realtime note (SitePlanViewer subscribes to `postgres_changes`) is true of the
  client, but the `supabase_realtime` publication contains no tables, so nothing arrives.
- `.map-cinema` (dark map token override) is referenced in globals.css comments but defined with
  the map styles, not here.

## Entry points
Wraps every route. Headers apply to `/:path*`.
