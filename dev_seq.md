Development Sequence
Phase 1 — Orchestrator handles this alone
The orchestrator runs serially with all four MCPs active. These tasks must complete in order before anything else.
0. Shell → read /docs directory, refer all SDLC docs in it
1. GitHub MCP → create repo: Xplore PDIM, private, main branch
2. GitHub MCP → clone locally, cd into it
3. Shell → pnpm create next-app@latest . --typescript --tailwind --app --no-src-dir
4. Shell → pnpm add @supabase/ssr @supabase/supabase-js mapbox-gl leaflet 
           gsap @studio-freight/lenis pannellum twilio jose zod
5. Shell → pnpm add -D @types/leaflet @types/mapbox-gl supabase
6. Supabase MCP → apply full schema (all 10 tables, triggers, indexes)
7. Supabase MCP → apply all RLS policies
8. Supabase MCP → create storage buckets with correct permissions
9. Shell → supabase gen types typescript --project-id ... > types/database.ts
10. Vercel MCP → create new and link project, set all environment variables
11. Shell → read CLAUDE.md
12. GitHub MCP → initial commit: "chore: project foundation"
13. GitHub MCP → create feature branches: feat/api-routes, feat/public-site, 
                  feat/admin-core

Phase 2 — Three terminals, three agents concurrently
Each agent gets its own Claude Code session with this opening prompt structure:
Terminal 1 — API Routes agent:
You are working on the NAVA platform. Read CLAUDE.md fully before starting.
Your task: Build all API routes. See docs/api-design.md for full contracts.
Branch: feat/api-routes
Files to create:
  - app/api/otp/send/route.ts
  - app/api/otp/verify/route.ts
  - app/api/leads/callback/route.ts
  - app/api/leads/site-visit/route.ts
  - app/api/storage/upload-url/route.ts
  - app/api/cron/retry-crm/route.ts
  - lib/twilio.ts
  - lib/crm.ts (stub with TODO for CRM credentials)
  - lib/jwt.ts
Do not build UI. Do not touch /app/(public) or /app/(admin).


Terminal 2 — Public Site agent:
You are working on the NAVA platform. Read CLAUDE.md fully before starting.
Your task: Build the public site shell, landing map, and entry popup.
Branch: feat/public-site
Files to create:
  - app/(public)/layout.tsx (persistent nav, Lenis scroll init)
  - app/(public)/page.tsx (landing — hero video + Mapbox map)
  - components/map/MapboxMap.tsx
  - components/map/ProjectPin.tsx
  - components/map/SidePanel.tsx (desktop)
  - components/map/BottomSheet.tsx (mobile)
  - components/map/LandmarkRoute.tsx
  - components/forms/EntryPopup.tsx
  - components/forms/OtpField.tsx (reusable OTP input)
  - components/nav/Navbar.tsx
Do not build site plan, plot detail, or admin pages.


Terminal 3 — Admin Core agent:
You are working on the NAVA platform. Read CLAUDE.md fully before starting.
Your task: Build admin auth, layout, and project management.
Branch: feat/admin-core
Files to create:
  - middleware.ts (Supabase Auth protection for /admin routes)
  - app/(admin)/admin/login/page.tsx
  - app/(admin)/admin/layout.tsx (sidebar nav)
  - app/(admin)/admin/projects/page.tsx (project list)
  - app/(admin)/admin/projects/[id]/page.tsx (edit project + phase list)
  - app/(admin)/admin/projects/new/page.tsx
  - components/admin/ProjectForm.tsx
  - components/admin/PhaseList.tsx
  - lib/supabase/client.ts
  - lib/supabase/server.ts
  - lib/supabase/middleware.ts
Do not build polygon tool or plot management.
Once all three complete: orchestrator merges to main, creates Phase 3 branches.


Phase 3 — Three agents again
feat/site-plan  → Leaflet viewer + plot detail + gallery + pricing + 360 + OTP forms
feat/polygon-tool → Admin polygon mapping, draw/edit/view modes, vertex handles
feat/plot-manager → Plot list + status edit + bulk pricing + plot detail edit


Phase 4 — Orchestrator integration
1. Merge all Phase 3 branches
2. GSAP ScrollTrigger pass: apply to all public pages
3. Lenis smooth scroll: wrap in root layout, register with GSAP
4. Supabase Realtime: site plan + admin polygon tool
5. vercel.json: add cron schedule for /api/cron/retry-crm
6. Vercel MCP → deploy preview, check logs
7. Smoke test all flows end-to-end
8. Playwright MCP → E2E tests for critical flows (OTP, lead submit, map)
9. Vercel MCP → promote to production
