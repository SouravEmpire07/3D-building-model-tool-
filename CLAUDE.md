PDIM XPLORE - Project Reference

Property inventory website for NAVA by Xsquared.
Public site plus admin dashboard. Code lives under `web/`.

Use this file as a compact operating guide. For full detail, read only the
specific docs/files needed for the task.

Start Here — Knowledge Base
- `knowledge/index.md` is the map of the whole app: architecture, request paths, every module,
  end-to-end flows, every table (purpose, access rules, triggers, who reads/writes it) and the
  decisions behind odd-looking code. Read it before exploring the code; follow its links instead
  of grepping.
- Keep it true: when a change alters a module, flow, table or rule, update the matching
  `knowledge/` file in the same commit, and run `node knowledge/check.mjs` (must pass) before
  finishing a phase. Format rules: `knowledge/README.md`.
- Database source of truth in the repo: `supabase/migrations/20261123000000_baseline.sql` (generated
  from the live catalog) plus any later migrations. Never edit the baseline; add a new migration.
- Managed-office work (branch `3d-office-view`): plan in `docs/managed-office/`, done one phase at a
  time, each phase only with the owner's go-ahead. Office code uses the layered pattern
  (`knowledge/decisions/data-access-patterns.md`).
- Office status invariants (Phase 6): an office unit's `units.status` is DERIVED from `office_units.office_status` by
  `office_units_sync_unit_status`; the DB trigger `units_guard_office_status` refuses every other change
  (`OFFICE:status_via_office`), even as `postgres` — change `office_units.office_status`, never `units.status`. The
  residential `/inventory` and `/mapping` pages redirect office projects to `/admin/projects/{id}`.
- `office_units` is the ONLY table in the `supabase_realtime` publication (owner, Nov 2026). Never publish `units`
  casually: production's SitePlanViewer already subscribes to it, so publishing turns residential live status on in
  production at once. Never publish a lease table. Office write actions also `revalidatePath` the project's public
  pages by EXACT internal path (`/{company}/{project}` and `/{company}/{project}/plan`, no type argument): a
  `'page'`/`'layout'` type tags `<path>/page|layout`, which never matches a cached concrete page (`_N_T_<path>`), and
  there is no layout at the project segment. Verify with `NEXT_PRIVATE_DEBUG_CACHE=1 pnpm start`.

Keeping This File Useful
- When you fix a non-obvious bug caused by a subtle constraint, coordinate
  system quirk, event propagation issue, or architectural invariant, add a
  short note here so future agents don't repeat it. One or two lines max —
  the invariant and why, not a full explanation.
- Do NOT add things agents can fetch themselves: DB schema (use Supabase MCP
  `execute_sql`/`list_tables`), storage buckets (`list_storage_buckets`),
  deployed URLs, or anything derivable from reading source files.
- This file describes v2 (`web/`). v1 code lives in `archive/v1/` (not built) and v1 data in
  the `archive` schema. When a v1 component is deleted or replaced, delete its notes here too —
  stale notes are what made this file contradict itself.

Working Style (read first)
- NO SYCOPHANCY. If a requested change, or anything the user proposes, is not a good
  idea, not good practice, or not recommended, OBJECT — say so plainly, explain why,
  and propose the better alternative. Do not blindly implement. The user has explicitly
  asked to be pushed back on; agreeing just to be agreeable is a failure, not politeness.
  After raising the concern, defer to the user's final decision.
- DELETE DEAD CODE ON SIGHT. If you find a component, export, helper, route, or file with
  zero references anywhere in the repo, remove it — don't leave it "just in case"; git has
  the history. Verify first with a repo-wide search for EVERY exported symbol (not just the
  filename), since a file can be dead while one of its exports is still imported elsewhere.
  Drop the now-empty directory too, and run `tsc --noEmit` after. Dead code is not harmless:
  a stale duplicate of a live component (e.g. two pricing panels with opposite formulas) will
  eventually be read as the source of truth and produce wrong data.

Core Stack
- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS v4.
- Supabase PostgreSQL, Auth, Storage, Realtime.
- Per-project public map: MapLibre GL JS + Maptiler (`components/map/ProjectMap.tsx`).
- Dedicated site view: image + SVG viewer using stored pixel coordinates
  (`components/site-plan/SitePlanViewer.tsx`).
- Admin polygon mapping: Leaflet CRS.Simple.
- No animation library and no 360 viewer are installed in v2 (v1's GSAP/Lenis/Pannellum stayed
  in `archive/v1`). A unit's 360 tour is a URL only.
- Package manager: pnpm.

Hard Rules
- **⛔ CRITICAL: Do NOT push to git or Vercel unless the user explicitly tells you to in their message.** Even if work is complete, local testing passes, or the code is ready — wait for explicit instruction to deploy.
- Never run `git push`, trigger Vercel deployments, or create PRs unless the user explicitly asks in that message.
- Never expose `SUPABASE_SERVICE_ROLE_KEY` in client code.
- Never store Supabase session access tokens in localStorage or sessionStorage.
- Never block lead submission on CRM push failure. Save to DB first.
- Unit status is exactly: `available`, `booked`, `sold`, `blocked`, `negotiation`.
- Status colors are locked:
  - available: `#22c55e`
  - booked: `#ef4444`
  - sold: `#7f1d1d`
  - blocked: `#9ca3af`
  - negotiation: `#f59e0b`
- All `/admin/*` routes must stay protected by `web/proxy.ts`. Do not recreate deprecated `middleware.ts` patterns.
- No Shadcn/Radix/MUI/component libraries.
- No Three.js, R3F, Framer Motion, or canvas animation. **WebGL exception (owner-authorised,
  Sep 2026):** MapLibre `CustomLayerInterface` using the map's OWN GL context is permitted —
  see `web/components/map/elevated-plan-layer.ts`. Still no 3D library and no new dependency.
  **SVG camera exception (owner-authorised, Nov 2026):** the managed-office viewers (public and
  staff, under `web/components/office/`) may ease their SVG camera with hand-written
  `requestAnimationFrame` code. No animation library, no canvas, and `prefers-reduced-motion`
  turns every camera move into a jump. Nowhere else.
- GSAP + Lenis are the only sanctioned animation libraries, and only on public pages (none is
  installed in v2 today). Admin pages are utility tools: no animation libraries, performance
  over aesthetics.
- File uploads must use signed upload URLs and direct browser-to-Supabase upload.

Security Invariants (read before touching auth, RLS, uploads, or public forms)
- RLS authz is keyed on SECURITY DEFINER helpers in the non-PostgREST `private` schema:
  `private.is_staff()`, `member_company()`, `can_read_project()`, `can_write_project()`,
  `can_set_status()`, `project_rank()`. NEVER write `USING (true)` for the `authenticated`
  role — Supabase can mint authenticated sessions for non-members. (v1's `private.is_admin()`
  is archived; don't use it.)
- "authenticated" != "admin". Every admin gate (`proxy.ts` guardAdmin, the admin layout, admin
  API routes such as `upload-url`) must verify an ACTIVE row in `public.members`, not merely
  that a user exists.
- Admin provisioning is MANUAL and done BY a super admin: the auth user is created with a
  password the super admin sets (`POST /api/admin/companies`, `/api/admin/invite`), which
  is shown once for hand-over. There is no invite link and no acceptance page.
- Public signups must stay DISABLED in Supabase Auth. The only authenticated users are members.
- Unit ownership (`landlords` / `unit_landlords`) is INTERNAL admin metadata: RLS has NO
  anon SELECT policy — never add one, and never render ownership on public pages. v2 has no
  admin UI for it yet (v1's Site View is not ported).
- Public enquiry writes go ONLY through service-role API routes (`/api/enquiries`, and
  `/api/saas/lead` for the marketing site), which validate every field and apply a per-IP
  (HMAC) rate limit counted in `submission_events`. There is NO anon INSERT policy on
  `enquiries` — never add one. NOTE: Turnstile is NOT verified server-side anywhere today (the
  widget renders only on the marketing `LeadForm`), and v1's `guardSubmission()` /
  `check_submission_quota` were not ported. Don't assume either protection exists.
- Admin sign-in is ONE step: email + password on the cookie browser client
  (`signInWithPassword`), then `/admin`. **There is NO second factor, and the app sends NO
  email at all** — no OTP, no magic link, no recovery mail, no SMTP configured and none
  planned. This is an owner-approved simplification, not an oversight: an emailed code cannot
  be delivered, so a code screen would only be theatre. `members.otp_bypass` (column dropped)
  and the whole two-step/ephemeral-client dance from v1 are DELETED — do not reintroduce either.
- Consequence: the password is the ONLY thing between a stranger and a company's whole
  inventory and its buyers' contact details. The compensating controls below are therefore
  load-bearing; weakening one is a real reduction in security, not a tidy-up.
- There is NO `/admin/forgot-password` and no self-service reset — the route was deleted
  because it mailed a recovery code. Recovery is: the super admin resets the password via
  `POST /api/admin/companies/[id]/owner-password` (staff-only, authorised from the CALLER's
  own member row: `is_active && company_id === null`) and reads the new one out. That route
  generates the password with WebCrypto (`lib/password.ts`, ambiguous glyphs excluded so it
  can be dictated), returns it ONCE in the response, and NEVER logs or stores it.
- Forced password change: `members.must_change_password`. Every reset and every provisioned
  account arms it, so a password a third party has seen is good for exactly one sign-in. The
  gate is in `proxy.ts` guardAdmin — it runs before EVERY `/admin/*` request, so a member
  holding such a password reaches `/admin/change-password` and nothing else; the (dash) layout
  repeats it as a second belt. `/api/admin/change-password` sets the password AND clears the
  flag in one server-side step (never two client calls), enforces `PASSWORD_MIN`, and requires
  the CURRENT password — with no second factor and no email recovery, a stolen session cookie
  must not be enough to take an account over permanently.
- `/admin/login` and `/admin/change-password` live OUTSIDE the `(dash)` route group, so the
  admin shell never renders for someone who has not cleared both gates. `/admin/login` is the
  only path reachable without a session (`isLoginPage` in proxy.ts).
- `/api/*` is OUTSIDE the proxy matcher, so NO API route is covered by any of the gates above.
  Every admin API route must re-check the caller's own member row itself — active, right scope,
  and (for privileged actions) `must_change_password` false. See `owner-password/route.ts`.
- Security headers / CSP live in `next.config.ts` (prod only). New external origins must be
  added to the CSP connect/img/script/frame lists or they will be blocked.

Performance Rules
- Do not add `export const dynamic = 'force-dynamic'` to public pages unless the page truly must be dynamic.
- On param'd routes (`[company]/...`), `export const revalidate` alone is SILENTLY IGNORED —
  without a `generateStaticParams()` (empty `return []` is enough) the route renders dynamically
  on every request. Every public page must have BOTH. Verify with `pnpm build`: public routes
  must show `●`, never `ƒ`.
- Public photos (heroes, galleries, tiles) go through `next/image` (fill + sizes + quality≤75) so
  Vercel serves resized AVIF/WebP. Exceptions: SitePlanViewer's plan image (coordinate-sensitive,
  loaded raw + preloaded via `<link rel=preload>` in plan/page.tsx) and imperative MapLibre marker
  DOM.
- Public cacheable Server Components should use `createStaticClient()` from `web/lib/supabase/server.ts`.
- Avoid reading `searchParams` in public Server Components; use client-side `useSearchParams()` inside Suspense.
- Keep heavy client libraries dynamically imported with `ssr: false` where already established.
- Keep Maptiler/Supabase preconnect hints if present.
- Run `pnpm build` after public route changes when possible and confirm route behavior has not regressed.

Token / Context Discipline
- Query Supabase narrowly. Prefer targeted `execute_sql` queries over `list_tables(verbose: true)` unless full schema is genuinely needed.
- Read targeted file sections with `rg`, `Select-String`, or line-focused commands before opening full large files.
- Avoid full build logs unless needed. Summarize errors and inspect only the relevant log section.
- Do not reread this entire file when a narrow section or local source file is enough.

Known Gotchas
- Office View in Map (`components/office/map/parallel-map.ts`): MapLibre needs BOTH the 0.1° lens
  (`setVerticalFieldOfView`) and `calculateTileZoom = (z) => z` on every source — the lens alone loads
  zoom 8–12 tiles and the street map goes blank. See `knowledge/decisions/office-map-parallel-camera.md`.
- CSS layers: globals.css sets `input, select, textarea, button { font: inherit; color: inherit }`
  UNLAYERED, and an unlayered declaration beats every layered one whatever its specificity — so
  a `.pl-btn { color }` inside `@layer components` silently loses on a `<button>` (it cost a
  round of invisible seg-item labels). Platform control colour/size/weight is therefore
  re-asserted in an unlayered block at the END of globals.css; never put a `text-[…]` or colour
  utility on a `.pl-field`/`.pl-btn`/`.pl-seg-item` — add a class there instead.
- Sidebar collapse state is a SERVER-READ COOKIE (`bsft_rail` on the platform console,
  `bsft_ca_rail` on the company admin — two tools, two preferences), never localStorage: both
  layouts are force-dynamic, so the first HTML already carries `data-collapsed`, and there is no
  frame where the rail is wrong. localStorage is unreadable until JS runs, which is exactly when
  the flash happens.
- In `.pl-table`, never pair a `width:1%` action column with a `width:100%` grow column — the
  1% squeezes the action cell UNDER its content and stacks its buttons vertically, blowing up
  every row height. The grow column already claims the slack.
- Native checkbox/radio chrome paints the SYSTEM accent (blue on Windows) unless `accent-color`
  is set. `.pl-shell` sets it to brand emerald; any new admin shell must do the same.
- Two admin shells, two scoped token blocks: `.pl-shell` (super admin, `--pl-*`) and `.ca-shell`
  (company admin, `--ca-*`). `.ca-shell` ALSO re-points the tenant `--color-*` tokens at brand
  values locally (plus `body:has(.ca-shell)`, to reach the two modals that portal to body) — that
  is why the company admin renders ivory although `@theme` is still cool grey, and why `.panel` /
  `.btn` / `.field` come along without being edited. It never re-points the five locked status
  colours or the massing greys. Repairs to those SHARED classes must be unlayered too (they are
  themselves unlayered), and `.ca-shell .btn-ghost:hover` / `.btn-danger` must stay AFTER
  `.ca-shell .btn:hover` — same specificity, source order decides.
- The acting-as (support session) treatment is COAL, not a hue: coal band + coal viewport frame
  with a 1px emerald hairline + coal rail head (`data-acting` on `.ca-head`). Do not reintroduce
  the old violet `#5b3fd6`, and do not reach for a status colour — peripheral vision reads
  luminance, and an inverted surface is the only one of its kind in the product.
- Site view 3D hit-test: the innermost rotate div in `SitePlanViewer.tsx` (the one with
  `rotateX(pitch)`) must stay FLAT — do NOT add `transformStyle: 'preserve-3d'` to it. The
  img + polygon SVG are coplanar; with preserve-3d Chrome keeps each polygon as a separate
  3D layer and native hit-testing fails on the receding (top) half of the tilt, making
  top-half units unclickable. Only the outer/scale divs keep preserve-3d (to carry the
  viewport `perspective` onto the tilt). Picking (`hitAtPoint`) uses
  `document.elementFromPoint()` as the primary hit-test (the browser's own projection —
  correct at every tilt because the plane is flat), with a manual `planMatrix` un-projection +
  point-in-polygon as a fallback. Do NOT go back to reading `e.target` at pointerdown:
  `setPointerCapture` is taken on the viewport in the same handler.
- Site view pointer capture: the viewport pan handler calls `setPointerCapture`, which
  can swallow clicks on FilterBar controls and popups. Those overlays must call
  `e.stopPropagation()` on `onPointerDown`. Unit/building polygons do the OPPOSITE — they must
  NOT stop pointerdown propagation, because the viewport handler needs the event to run the
  hit-test and set up tap/pan. Selection happens at the viewport level, not on the polygon.
- Landmark route double-pin: `LandmarkRoute.tsx` draws only route lines + distance badges.
  Do NOT add destination/landmark markers there — `LandmarkLayer.tsx` already places the
  landmark pins. Adding one in the route component creates a duplicate.
- Landmark pin hover: never apply `transform` or `translateY` to the MapLibre marker
  wrapper element — it shifts the geo-anchor. Animate only an inner child element
  (see `landmark-pin.css`). Also never set `position` on the marker root classes: same
  specificity as maplibre's `.maplibregl-marker { position:absolute }`, so bundle order decides
  and every pin can fall into layout flow (full-width, wrong place). The marker root is already
  a containing block for absolute children.
- Component memoization: FilterBar, UnitPopup, StatusLegend, SurfaceSwitcher, UnitRail are
  wrapped in React.memo() to prevent re-renders when parent state (zoom/pan/hover) updates.
  Prop identity matters.
- Mobile viewport heights: Use literal `100dvh` (dynamic viewport — no mobile nav-bar overlap) for
  full-screen shells. On desktop `100dvh` == `100vh`, so it changes nothing there. Do NOT route these
  heights through a CSS variable (e.g. `var(--app-height)`): a full-screen container whose visible
  content is all `position:absolute; inset:0` collapses to 0px — blank screen — if the variable
  ever fails to resolve (stale dev CSS, load order). A literal value can't fail this way. Inline
  styles can't carry a `100vh` fallback declaration; where a real `<style>` block exists use the
  dual declaration `min-height:100vh; min-height:100dvh;`.
- Do NOT run `pnpm build` while the dev server is running — `next build` overwrites the same `.next/`
  the dev server serves from, corrupting its chunks/CSS (stale styles → blank/broken pages). Stop the
  dev server first, or use `.\node_modules\.bin\tsc.CMD --noEmit` to type-check without touching `.next`.
- Mobile-first responsive strategy: Use inline `isMobile = window.innerWidth < 768` checks in components
  that need conditional rendering (see SitePlanViewer). Hide heavy content on mobile; keep critical
  actions visible (buttons, links).
- Mobile grid layouts: Specs grids should be 1 column on mobile (`grid-cols-1 sm:grid-cols-2...`), not 2+,
  to ensure readability (e.g. unit detail specs).
- Full-screen overlays on public pages MUST portal to `document.body` (`createPortal`). Any ancestor
  with a CSS `transform` or transform `animation` becomes the containing block, so a
  `position:fixed` overlay nested inside it is clipped to that ancestor, not the viewport.
- Document viewing: `documents` is a PRIVATE bucket. Public viewing goes through
  `/api/docs/[id]` (service role, 302 to a 300s signed URL, gated on the project being
  published) — do NOT add an anon storage read policy.
- Pricing convention (`components/unit/UnitPricing.tsx`, carried over from v1): `cost_per_sqft`
  is the BASE rate EXCLUDING premiums, base = rate × area, and the total is base + every itemised
  charge. Facing/corner/park premiums must be itemised as `per_sqft` charges, never folded into
  the rate — the panel shows buyers what each premium costs and why.
- `percentage` charges carry a `basis` (`charge_basis`): `base` (rate × area) or
  `base_plus_charges` (stamp duty and the like). Use `base_plus_charges` instead of v1's trick of
  faking such a line as a `flat` rupee amount.

v2 Model (apartments + plots; schema `public`, v1 moved to `archive`)
- Inventory model: project → block? → building? → floor? → unit. Project and unit are
  mandatory, every middle level optional — that is how plots, villas, clubhouses and towers
  are one model. Types in `web/types/db.ts`; row types MUST be `type` aliases, never
  `interface` (an interface has no implicit index signature, so supabase-js generics collapse
  to `never`).
- A polygon belongs to the (unit, SURFACE) pair, not the unit: `unit_shapes.floor_id` null =
  drawn on the project site plan (plots), set = that floor's plan. One unit with two shapes is
  a duplex.
- ⚠️ v2 REVERSES v1's y-axis convention: `unit_shapes.polygon` is `[[x, y]]` in image pixels
  with the origin TOP-LEFT, y DOWN — already the SVG convention, so the viewer, the map and
  `lib/geo.ts` never flip. The ONLY flip is `lib/leaflet-coords.ts`, converting to/from
  Leaflet CRS.Simple lat for the admin editor. (v1's `archive.plots.polygon_coordinates`
  stored y as Leaflet lat — origin at the image BOTTOM — and needs `y_svg = imageH - y_db`.)
- A surface image's NATURAL pixel size IS its polygon coordinate space, so every plan uploader
  measures it in the browser (`lib/image-dims.ts`) instead of asking. Changing a floor's
  plan size RESCALES its existing shapes (`setPlanDims` in `structure/FloorList.tsx`) — without
  that, replacing a plan silently moves every unit on it.
- `units.identifier` is composed by a DB trigger from `projects.identifier_pattern`; never
  write it from a client. `plan`, `map` and `documents` are static routes under `/{project}`,
  so they must never be reachable as an identifier — `RESERVED_UNIT_SLUGS` in `lib/tenant.ts`
  plus the `units_identifier_not_reserved` CHECK.
- Roles: `members.company_id IS NULL` = platform staff. Staff may "act as" a company via the
  httpOnly `bsft_acting_company` cookie (`lib/acting-company.ts`, written only by
  `/api/admin/act-as`, honoured only for staff). Per-project rank mirrors
  `private.project_rank` in `lib/admin.ts` `projectRank()`; write needs rank ≥ 2, and a VIEWER
  may change unit status and nothing else.
- The site view RESTS AT FIT and letterboxes deliberately (v1 rested at fill/cover). Cover is
  only defensible on a wide desktop: a ~2000x1400 plan on a 390px portrait phone crops to about
  a THIRD of its width, which is why the whole layout was unreadable there. The remainder is
  treated as a mount (vignette + hairline + drop shadow), not a gap. The single knob for more
  fill is the rest scale in the intro / `snapToFit` / `zoomBy` floor. Keep panning bounded to the
  image; do not use MapLibre for this viewer.
- Unit polygons on the site view render as `roundedPolygonPath()` `<path>`s, not raw
  `<polygon>`s.
- Unit labels on the site view are screen-sized `<text>` inside the same FLAT svg plane as the
  paths, `pointer-events: none` so they never shadow their own polygon in `elementFromPoint`,
  counter-rotated against bearing, and dropped when the shape is too small on screen.
- `.map-cinema` REDECLARES the design tokens (`--color-ink`, `--color-muted`, …) to their dark
  values so panels inherit the cinematic register without class changes. Any new marker DOM
  inside the map must therefore style itself with literal colours, not tokens, or it inherits
  the dark palette and disappears. `.maplibregl-marker` carries a carve-out resetting them.
- Map selection colour is azure `#38b6ff`, deliberately outside the status palette: no status
  colour is blue, so a highlight can never be misread as inventory state. Never select with a
  status colour.
- `floorToLngLat` stretches a floor plan to the building's footprint bbox, so a footprint
  traced at a different aspect ratio than the plan image distorts it (shapes distort with it,
  so they stay registered). `geo_bounds` carries no rotation — a site plan drawn off-north
  must be corrected where it is authored, not on the map.
- The floor view is ONE frame, not a Plan/Section toggle: the tower cut at the selected level,
  the floor's own plan drawn at its REAL altitude on the cut by a custom WebGL layer
  (`elevated-plan-layer.ts`, owner-authorised — see Hard Rules), and the unit plates as a low
  ledge on the plan. The only control is a camera one, `topDown`. Two things in
  `elevated-plan-layer.ts` are load-bearing and must not be "simplified":
  (a) vertices are stored LOCAL to the quad centre and the centre's translation is folded into
  the matrix in JS doubles before upload — `mainMatrix`'s scale terms are ~3e5 and a uniform is
  float32, so absolute mercator coords lose ~14px; MapLibre hands the matrix over as a
  Float64Array precisely so this works.
  (b) the layer sets NO depth/blend state of its own: `renderingMode: '3d'` already gives it the
  same depth mode `fill-extrusion` gets, which is what makes it interleave with the stump, the
  plates and neighbouring towers. The quad writes depth deliberately (unlike a translucent shell,
  everything it hides is meant to be hidden) and discards `a < 0.02` so a transparent plan margin
  cannot stamp an invisible depth rectangle over the tower.
- Vertical spacing in the floor view is deliberately TIGHT (`FLOOR_STACK` in `altitude.ts`):
  under perspective two surfaces `d` apart misregister on screen by `d·tan(pitch)`, so the 5cm
  plan→plate gap costs ~1.4px at 52° where a comfortable-looking 0.5m would cost 14px and slide
  the plates off the drawing.
- The floor camera cannot use `cameraForBounds` alone: it answers for the GROUND, and a floor 90m
  up is both nearer and off-axis. `liftedCamera()` corrects zoom and centre; without it a tall
  tower's floor simply frames off the top of a phone screen.
- `next/dynamic` with `ssr: false` is ILLEGAL in a Server Component (build error at request
  time, invisible to tsc). Put the dynamic import in a `'use client'` shell — see
  `components/site-plan/PlanShell.tsx`.

Multi-Tenant (READ before touching routing, proxy, RLS, or SEO)
- The app is MULTI-TENANT: one `companies` row per client, served at
  `{slug}.xploresft.com` (the slug IS the subdomain). Public URLs never contain
  the company — `proxy.ts` reads the Host, resolves the company slug via
  `lib/tenant.ts` `companySlugFromHost()`, and REWRITES every public path into
  the internal `app/(public)/[company]/...` tree (e.g. `nava.xploresft.com/foo/plan`
  → `/nava/foo/plan`). All in-app links are host-relative and unprefixed.
- Unknown/apex/preview/localhost hosts fall back to `DEFAULT_COMPANY_SLUG` (nava).
  `{slug}.localhost:3000` works in dev without DNS.
- ADMIN HOSTS (`adminScopeFromHost` in lib/tenant.ts): `admin.booksft.*` = PLATFORM
  super-admin dashboard; `{slug}.admin.*` = that company's admin (covered by the one-time
  Vercel wildcard `*.admin.xploresft.com` — the `admin.{slug}.*` form is parsed too but needs
  an explicit per-slug Vercel domain, so don't rely on it). proxy.ts guardAdmin redirects a
  company admin on the wrong host to their own host. On a tenant host, staff are scoped to the
  host company in `lib/admin.ts` (acting cookie first, then the host), because a staff
  member's RLS sees all companies — admin queries must use that resolved company, not RLS
  alone. Bare `localhost:3000/admin` = platform scope.
- Wildcard DNS `*.xploresft.com` → this Vercel project makes new subdomains work
  with ZERO infra per company: creating a `companies` row = the site is live.
  Env: `NEXT_PUBLIC_TENANT_ROOT_DOMAIN`, `NEXT_PUBLIC_DEFAULT_COMPANY_SLUG`.
- Every public query MUST filter by `company_id` (or join through projects). RLS
  is company/project-scoped via the `private.*` helpers listed under Security Invariants.
  A member with `members.company_id = NULL` is PLATFORM STAFF (sees/creates all companies).
  Company members get their own company only.
- Per-tenant SEO: `tenantSeoFor(company)` in `lib/seo/site.ts` derives brand,
  location, keywords, canonical origin from the company row (the old NAVA
  `BRAND` const is a fallback only). `buildMetadata(tenant, …)` in `lib/seo/metadata.ts`.
- OG images are served by `app/api/og/route.tsx` (`/api/og?c=slug&p=project`), NOT
  the file-convention `opengraph-image.tsx` — the latter breaks under the proxy
  rewrite (Next builds its URL from the internal `/[company]` path → double-prefix).
- Legacy `/project/{slug}...` URLs 301 to `/{slug}...` in `proxy.ts`.
- `companies_slug_reserved` (DB CHECK) and `RESERVED_COMPANY_SLUGS` /
  `RESERVED_PROJECT_SLUGS` (`lib/tenant.ts`) must stay in sync — the former guards
  subdomains, the latter guards first-path-segment project slugs.

Subscription / Billing (SaaS — sales-led, manual billing, Razorpay-ready)
- Each company has one `company_subscriptions` row: status is exactly `active | suspended |
  deleted` (CHECK), plus contract/limit fields (`expires_at`, `suspend_grace_days`,
  `max_projects`, `project_limit_mode`, `max_projects_by_kind`, `max_members`, contract amounts,
  `billing_email`, `gstin`). (trialing/past_due/canceled, `plan`, razorpay_* belong to v1's
  `archive.company_subscriptions` — not v2.) Billing is NOT on `companies` (that's
  anon-readable) — this table is super-write / own-company-read only. Only platform staff change
  status (a company admin must not be able to un-suspend themselves).
- Public gate: `public.company_is_active(uuid)` (SECURITY DEFINER, anon-executable so the
  gate works without exposing billing; true only when status = 'active', missing row ⇒ active).
  The `[company]` layout renders `<PausedSite>` instead of the site when false — it covers the
  whole public subtree. `lib/company.ts` `isCompanyActive()` is FAIL-OPEN — a transient error
  must never dark a paying tenant.
- Admin: `app/(admin)/admin/(dash)/layout.tsx` + `components/admin/SubscriptionState.tsx`. A
  company member whose subscription is not `active` gets `SubscriptionLock` instead of the
  dashboard; staff are never locked and see a `BillingNotice` strip instead. For active
  companies the strip warns about contract expiry.
- Provisioning is sales-led via `POST /api/admin/companies` (staff only): creates company +
  subscription + the owner's auth user, with a password the super admin sets and hands over
  once; `must_change_password` is armed (see Security Invariants). Billing is MANUAL — staff
  set status on the company page after invoicing.

Storage tenant isolation (read before touching uploads)
- Every upload is namespaced under `{companyId}/…`. `FileUpload` (the only caller of
  `/api/storage/upload-url`) prepends it. The route ENFORCES that a non-staff member's `path`
  starts with their own `company_id/` — so a tenant can't overwrite another tenant's files even
  by guessing a project id. Staff (company_id null) are unrestricted. Every uploader must pass
  `companyId`. Pre-multi-tenant NAVA files live at old un-prefixed paths (still served by their
  stored URLs).

Current Public Routes (per company; company = the subdomain, invisible in the path)
- `/` company landing.
- `/[project]` project landing.
- `/[project]/plan` dedicated image-based site view.
- `/[project]/map` per-project MapLibre map (404 when `map_view_enabled` is false).
- `/[project]/documents` project documents.
- `/[project]/[identifier]` unit detail.

Supabase Patterns
- Public cacheable reads: `createStaticClient()`.
- Auth-aware server reads/API routes: `createServerClient()`.
- Client components/admin CRUD: `createBrowserClient()`.
- Realtime unit status updates: SitePlanViewer subscribes to `units` by `project_id`, but `units` is NOT in the
  publication (only `office_units` is), so residential plans do not update live. Office views use
  `useOfficeLiveStatus` (`components/office/viewer/`).
- Do not write raw SQL in React components.

Map view (per project) — ONE image + cutout
- ONE artwork: `site_plan_image_url`. The map overlay uses `map_overlay_image_url` when set — a
  SAME-DIMENSIONS transparent-PNG cutout of that same image. Same dims ⇒ same polygon space;
  never introduce a differently-sized map image.
- Pin to map is `components/admin/GeoTagModal.tsx`; it saves `projects.geo_bounds`. It is
  deliberately simpler than v1's: no rotation, no decorators, no cutout tool (the
  `map_decorators` table exists but nothing in v2 writes it). Its opacity slider is a
  TRANSIENT alignment aid only (not persisted).
- `lib/map/site-plan-layer.ts`: raster and polygons share ONE zoom fade band, 14.4 → 0 to
  16.4 → full.
- Landmarks are COMPANY-wide (`landmarks.company_id`). Routing (`lib/map/landmark-routing.ts`)
  uses the OSRM demo server under the fixed layer ids `landmark-route-line` (+ `-dash`).
  `router.project-osrm.org` must stay in the CSP connect-src (next.config.ts) or prod routing
  silently dies.
- `map_view_enabled` (default true) gates ONLY the on-map overlay (`/[project]/map`); the site
  view at `/plan` is ALWAYS available. Add `map_view_enabled` to any new project query that
  links to the map.

Storage uploads — cache-busting (invariant)
- Any upload that REUSES a fixed storage path (site-plan.jpg, hero.jpg, logos,
  map-overlay.png, …) MUST store a cache-busted URL (`url + '?v=' + Date.now()`): replacing
  the file keeps the same URL and stale browser/CDN caches keep serving the OLD image (this
  caused mismatched "stretched" site plans). `FileUpload` / `lib/storage.ts` do this by default
  for public buckets — keep it on unless the path is unique. Timestamped/UUID paths don't need it.

MapLibre Usage
- Use MapLibre only for geographic/public map surfaces.
- Keep `maplibre-gl` imports inside client-only map components.
- Use Maptiler style URLs with `NEXT_PUBLIC_MAPTILER_KEY`.

Useful Files
- `web/components/site-plan/SitePlanViewer.tsx`
- `web/components/site-plan/FilterBar.tsx`
- `web/components/site-plan/UnitPopup.tsx`
- `web/components/admin/polygon/PolygonEditor.tsx`
- `web/lib/leaflet-coords.ts`
- `web/components/map/ProjectMap.tsx`
- `web/components/map/elevated-plan-layer.ts`
- `web/lib/map/site-plan-layer.ts`
- `web/lib/supabase/server.ts`
- `web/types/db.ts`

Verification
- Prefer `pnpm.cmd build` on Windows if PowerShell blocks `pnpm.ps1`.
- If build fails on Google Fonts/network, run `.\node_modules\.bin\tsc.CMD --noEmit` for TypeScript verification.
- When starting dev server on Windows, check existing listeners first. Do not kill running servers unless the user asks.

Monthly Activity Tracker (cross-project log)
- `C:\Users\XploreSFT\Projects\monthly_activity_tracker.md` logs one line per completed activity across all projects.
- Update it ONLY after a full activity/feature is completed and verified — not every chat, never mid-task.
- Read the current month section first, then merge: append `[Xplore-PDIM] short title` to today's day line under the right week (create month/week/day headings if missing — format is shown in the file). Update or replace an existing entry rather than duplicating it.
- Titles only — a few words, no explanations.
