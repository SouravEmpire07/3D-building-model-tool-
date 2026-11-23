---
id: modules/marketing
type: module
title: BookSFT marketing site
summary: The product landing page on booksft.{root} with an animated demo plan and the sales lead form.
pattern: none
files: [web/app/(marketing)/, web/components/marketing/, web/components/forms/]
tables: [public.saas_leads]
depends_on: [modules/api-public, modules/app-shell, modules/proxy-and-tenancy, modules/seo]
used_by: [modules/platform-console]
updated: 2026-11-23
---

# BookSFT marketing site

## Purpose
Sells the product itself (not a tenant). Served only on `booksft.{TENANT_ROOT_DOMAIN}` or
`booksft.localhost`: `proxy.ts` rewrites that host's paths to `/booksft…`. Its one data path is
the lead form → `POST /api/saas/lead` → `saas_leads`, which staff work in
[platform-console](platform-console.md) (`/admin/platform/enquiries`).

## Key files
- `app/(marketing)/booksft/layout.tsx` — wraps in `.mk`, loads Rethink Sans + IBM Plex Mono via
  `next/font/google`, metadata (`metadataBase = MARKETING_ORIGIN` from `lib/seo/site.ts`, icon
  `/booksft-icon.png`).
- `app/(marketing)/booksft/page.tsx` — static landing: hero (`MarketingNav`, `PlanHero`), pain
  section (plot 42), demo (`DemoPlan`), run/member sections, contact (`LeadForm`). External demo
  link `https://demo.xploresft.com`.
- `app/(marketing)/booksft/marketing.css` — page styles; `--st-*` vars repeat the locked status
  colours.
- `components/marketing/plan-data.ts` — fictional layout geometry (`PARCELS`, `ROADS`, `PARK`,
  `PLAN_W/H`, `HERO_FLIPS`) and a 4-status `STATUS_COLOR` using the locked hexes (no `blocked`).
- `PlanSvg.tsx` (pure SVG drawing, dark/light), `PlanHero.tsx` (flips a plot every 4.2 s),
  `DemoPlan.tsx` (HTML plot cards over the SVG, hover flip, click detail, status flips started by
  IntersectionObserver), `MarketingNav.tsx` (scroll-aware nav), `Reveal.tsx` (once-only reveal).
  All honour `prefers-reduced-motion`; no animation library (CSS + intervals only).
- `components/marketing/LeadForm.tsx` — name, company, email, phone (digits only, ≥10), city;
  posts to `/api/saas/lead` with `device_id` (`lib/device-id.ts`) and `captcha_token`.
- `components/forms/Turnstile.tsx` — Cloudflare Turnstile widget, rendered only when
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set; injects `challenges.cloudflare.com` api.js (allowed in
  the CSP). Used only by `LeadForm`.

## Invariants and gotchas
- The captcha token and device id are sent but IGNORED by the route; Turnstile's comment claims
  "the server-side verifier is skipped too", but no verifier exists anywhere.
- `LeadForm` maps only `error === 'rate_limited'` to the friendly message; the route never sends
  that string (see [api-public](api-public.md)).
- The marketing route tree sits under the root layout, so the IBM Plex stylesheet from
  `app/layout.tsx` also loads here.
- Do not reach `/booksft` paths on a tenant host expecting this site: only the marketing host is
  rewritten; elsewhere `/booksft` would be read as a project slug of the tenant.

## Entry points
`https://booksft.{root}/`.
