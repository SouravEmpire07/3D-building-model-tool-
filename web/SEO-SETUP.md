# SEO setup & launch checklist — NAVA by Xsquared

Technical SEO is implemented in code. The items below are what *you* still need
to plug in (env values) and do off-site (search-engine + local listings).

---

## 1. Environment variables

Add to `web/.env.local` (local dev) **and** Vercel → Settings → Environment
Variables (Production). Nothing fake ships — the verification tag, social links
and phone only render when their variable is set.

| Variable | Needed? | What it does |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Optional | Canonical origin override. The production domain `https://booksft.xploresft.com` is already the built-in default, so this only needs setting if the site moves to a different host. |
| `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` | Recommended | The token from Google Search Console's "HTML tag" verification (the `content` value only). |
| `NEXT_PUBLIC_SOCIAL_LINKS` | Optional | Comma-separated profile URLs (Instagram, Facebook, YouTube, LinkedIn). Populates `Organization.sameAs`. |
| `NEXT_PUBLIC_CONTACT_PHONE` | Optional | Public sales number in `+91…` form. Adds `telephone` to the business structured data. |

> The canonical domain (`https://booksft.xploresft.com`) is baked into
> `web/lib/seo/site.ts`, so canonical/sitemap/OG URLs are correct on deploy with
> no env setup. The only must-do is the off-page work in section 3.

---

## 2. What was built (in code)

- **Per-page metadata** (`generateMetadata`) on every public route — titles,
  descriptions, keywords, canonical URLs. Fixed the placeholder `BookSFT` /
  `Xport` `<title>`s → **NAVA by Xsquared**.
- **`sitemap.ts`** — generated live from Supabase: home, map, book, each
  published project + its plan/documents + every non-blocked plot. Draft
  projects (e.g. Kandavara, `is_published = false`) are excluded automatically.
- **`robots.ts`** — allows the public site, blocks `/admin` + `/api`, points to
  the sitemap. **`manifest.ts`** — PWA/brand manifest.
- **Structured data (JSON-LD):** `RealEstateAgent` + `WebSite` site-wide;
  `Product` + `AggregateOffer` per development; `Product` + `Offer`
  (price/availability) per plot; `Place` with geo-coordinates; `BreadcrumbList`;
  `ItemList`.
- **Dynamic OG share images** (`next/og`) — a default branded card + a
  per-project card (auto-applied to plan/plot/documents).
- **Crawlable content** server-rendered into the JS-only pages (landing, map,
  plan), which previously showed search engines an empty shell: a real `<h1>`,
  locality copy, and internal links. The plan page now links to **every plot**,
  giving Google a crawl path to all plot detail pages.
- `lang="en-IN"`, per-route canonicals, and image `alt` fixes.

---

## 3. Off-page — after deploying with `NEXT_PUBLIC_SITE_URL` set

1. **Google Search Console** — https://search.google.com/search-console
   - Add a property for your domain → verify with the **HTML tag** method →
     paste the token into `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION` → redeploy.
   - **Sitemaps** → submit `https://YOUR_DOMAIN/sitemap.xml`.
   - **URL Inspection** → "Request indexing" for `/`,
     `/project/manchanbale`, and `/project/manchanbale/plan`.
2. **Google Business Profile** — https://business.google.com
   - Create a profile for NAVA (category: *Real Estate / Property Developer*),
     set the Chikkaballapur location, add photos, phone and hours.
   - This is the **single biggest lever** for "NAVA Manchanbale" and local
     map-pack visibility. Once you have a public number, set
     `NEXT_PUBLIC_CONTACT_PHONE`.
3. **Bing Webmaster Tools** — https://www.bing.com/webmasters → import from GSC →
   submit the same sitemap. (Bing also feeds Copilot / ChatGPT search.)
4. **Listings & backlinks** — list Manchanbale on 99acres, MagicBricks,
   Housing.com and NoBroker with a link back, and get coverage on
   Chikkaballapur / North-Bengaluru property blogs. This authority is what moves
   the competitive head term *"plots in North Bangalore"* over time.

---

## 4. Verify

- Stop the dev server, then `cd web && pnpm build`. Confirm `/sitemap.xml`,
  `/robots.txt`, `/manifest.webmanifest` and `/opengraph-image` render.
- View-source any project page — you should see `<title>`,
  `<meta name="description">`, `<link rel="canonical">`, `og:` tags and a
  `<script type="application/ld+json">` block.
- Run a deployed URL through the Google Rich Results Test:
  https://search.google.com/test/rich-results
