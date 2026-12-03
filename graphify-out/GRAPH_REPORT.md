# Graph Report - Xplore-PDIM  (2026-12-03)

## Corpus Check
- 498 files · ~404,734 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 16 file(s) not represented in the graph (top: .css 9, (none) 2, .csv 2)

## Summary
- 3852 nodes · 9952 edges · 173 communities (136 shown, 37 thin omitted)
- Extraction: 97% EXTRACTED · 3% INFERRED · 0% AMBIGUOUS · INFERRED: 306 edges (avg confidence: 0.87)
- Token cost: 1,451,160 input · 0 output

## Community Hubs (Navigation)
- Public Tenant Pages
- Admin Server Auth Core
- Knowledge Base Flows
- Project Map (MapLibre)
- Site Plan Viewer
- v2 Foundation Schema
- Platform Company Ledger
- Admin Modules Docs
- Office Model Service
- Baseline Migration Tables
- Inventory Table Docs
- Office Editor Service
- Office Editor Actions UI
- Tenancy and SEO Docs
- Office Editor and Leases UI
- DB Functions and Roles Docs
- Office Map View Camera
- SVG Renderer and Facade
- File Upload and Storage
- Create Project Form
- Managed Office Module Docs
- Polygon Editor
- Scene and Landscape Builder
- Admin API Company Routes
- v1 Plots Design Docs
- Structure Editor UI
- Office Tables Migration
- BookSFT Landing Demo
- Admin Dashboard Layout
- Archive v1 Schema
- Unit Editing UI
- Package Dependencies
- Inventory Table and Formatting
- Known Issues and Flows
- Office Live Status
- Landmark Routing
- Office Leases Service
- Manyata Seed Builder
- Shared Query Types
- Floor List and Levels
- Office Units Service
- NAVA Brand Identity PDF
- NAVA Brand PDF Copy
- Units and Media Tables
- Platform Company Forms
- Structure and Projects Docs
- Tenant Proxy Routing
- Subscription Limit Triggers
- Unit Split Comparison Script
- Unit Editor and Actions
- Office Viewer State
- Enquiry and Lead Routes
- Team and Unit Pricing
- Live Unit Split Script
- SaaS Leads Admin
- Visual Identity Design
- Company Admin Plan
- Office Schema Plan
- Knowledge Check Script
- Office Units SQL Functions
- View in Map Design
- Office Site SQL Functions
- Limits and Password Change
- Shape Pad Drawing
- Floor Hover Summary
- Public API and Enquiry Docs
- Site Plan Filters
- Office Planning Decisions
- Phase 4 Units and Leases
- Structure Tables Docs
- Office Tower SQL Functions
- Phase 2 Model Viewer Plan
- Phase 0 Baseline Plan
- Office 3D Realism Design
- Roads Seed Script
- Phase 1 Foundations Plan
- Site Photos and Master Plan
- Project Map Module Docs
- Office Editor State Rules
- Office Geometry and Units
- Phase 3 Editor Plan
- Phase 5 Public View
- Archive Plots Schema
- Tower Panel UI
- Tower Outline Maths
- Office Review Fixes SQL
- Unit Ownership Triggers
- Charges Editor
- TypeScript Config
- Design System Prototypes
- Geo Seed Scripts
- Plan Viewer and Polygon Docs
- Parallel Map Setup
- Office Projects Service
- Geo Tag Modal
- Renderer Types and Trees
- Park Boundary Maths
- Map Frame Maths
- Landscaping and OSM Roads
- Platform Navigation
- Lifecycle Cron Route
- Public Unit Card
- Office Editor Repository
- Project Reference (CLAUDE.md)
- Unit Identifier Triggers
- Elevated Plan Map Layer
- Phase 6 Live Status
- Phase 3 Editor Design
- Submission Quota Tables
- Landmark Manager
- Site View and Policies
- Landing Prototype Panels
- Members and Archive Docs
- NAVA Logo and Colours
- Uploads and Storage Docs
- Tenant Tables and RLS
- Seed Check Script
- Joint Sketch Layout
- Joint Sketch Copy
- Members and Activity Log SQL
- Database Types
- Platform Home Page
- Office Brainstorm Decisions
- Manyata Unit Split Spec
- Lifecycle and Purge Docs
- Lease Tables Docs
- Geo Seed Tests
- Charges Tables Docs
- Office Projects Table Docs
- Site Plan Prototype Script
- Subscription Tables Docs
- Polygon Editor Callbacks
- Charge Group List
- update() scroll-progress animator
- private.can_read_project / can_write_pro
- booksft/layout.tsx
- Props
- Aerial photo: layout under construction 
- office_demo_manyata.sql
- app/layout.tsx
- publicPagesToRebuild()
- next.config.ts
- pnpm-workspace.yaml
- .mcp.json
- postcss.config.mjs
- vercel.json
- ru_turns table (LLM turn telemetry, unre
- App icon (favicon): white letter B on da

## God Nodes (most connected - your core abstractions)
1. `next` - 106 edges
2. `react` - 93 edges
3. `createBrowserClient()` - 75 edges
4. `createServerClient()` - 71 edges
5. `Project` - 56 edges
6. `Managed office, layered (module)` - 55 edges
7. `Xplore-PDIM / BookSFT knowledge base index` - 50 edges
8. `Postgres functions and triggers (module)` - 47 edges
9. `Pt` - 43 edges
10. `vitest` - 43 edges

## Surprising Connections (you probably didn't know these)
- `lib/format.ts (inr, sqft)` --references--> `inr()`  [EXTRACTED]
  knowledge/modules/app-shell.md → web/lib/format.ts
- `P3 Site Plan View Prototype (Manchanbale Phase 1)` --semantically_similar_to--> `SitePlanViewer (image + SVG site view)`  [INFERRED] [semantically similar]
  docs/Design/pdim-xplore/project/Public/Site Plan.html → CLAUDE.md
- `P1 Landing Map Prototype` --semantically_similar_to--> `ProjectMap (MapLibre GL + Maptiler)`  [INFERRED] [semantically similar]
  docs/Design/pdim-xplore/project/Public/Landing Map.html → CLAUDE.md
- `ActingCompanyBar (+ UnscopedStaffBar, EnterCompanyButton)` --references--> `ActingCompanyBar()`  [EXTRACTED]
  knowledge/modules/admin-shell.md → web/components/admin/ActingCompanyBar.tsx
- `AdminNav (rail navigation)` --references--> `AdminNav()`  [EXTRACTED]
  knowledge/modules/admin-shell.md → web/components/admin/AdminNav.tsx

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Locked status colours and azure selection restated across CLAUDE, DESIGN and PRODUCT** — claude_locked_status_colors, claude_map_selection_azure, design_status_colours_not_brand, product_non_negotiables [INFERRED 0.95]
- **Password-only admin auth and its compensating controls** — claude_single_step_admin_sign_in, claude_forced_password_change, claude_proxy_ts_guardadmin, claude_rls_private_helpers [EXTRACTED 1.00]
- **Public prototype flow: Brochure to Landing Map to Site Plan** — docs_design_pdim_xplore_project_public_brochure_brochure_landing, docs_design_pdim_xplore_project_public_landing_map_p1_landing_map, docs_design_pdim_xplore_project_public_site_plan_p3_site_plan_view, docs_design_pdim_xplore_project_index_screen_map [EXTRACTED 1.00]
- **OTP + Lead Submission Flow** — docs_api_design_otp_send_route, docs_api_design_otp_verify_route, docs_api_design_verification_jwt, docs_api_design_leads_callback_route, docs_api_design_leads_site_visit_route, docs_api_design_pushleadtocrm, docs_api_design_cron_retry_crm_route [EXTRACTED 1.00]
- **Office Layered Write Path (screen -> action -> service -> repository -> DB function)** — docs_managed_office_02_architecture_layered_backend, docs_superpowers_plans_2026_11_23_phase_1_foundations_createofficeprojectaction, docs_superpowers_plans_2026_11_23_phase_1_foundations_office_projects_service, docs_superpowers_plans_2026_11_23_phase_1_foundations_office_projects_repository, docs_superpowers_plans_2026_11_24_phase_3_editor_editor_server_code, docs_superpowers_plans_2026_11_23_phase_2_model_viewer_getofficemodel, docs_superpowers_plans_2026_11_23_phase_2_model_viewer_office_model_repository [INFERRED 0.85]
- **Office Status Integrity (office_status drives units.status)** — docs_managed_office_05_database_schema_office_status_enum, docs_managed_office_05_database_schema_office_units_sync_unit_status, docs_managed_office_05_database_schema_units_guard_office_status, docs_managed_office_05_database_schema_office_units_guard_viewer, docs_superpowers_plans_2026_11_23_phase_1_foundations_status_helpers, docs_managed_office_06_decisions_and_open_questions_decision_38_status_guard [INFERRED 0.85]
- **Office live status flow (publication, subscription, parse, patch)** — docs_superpowers_specs_2026_11_25_phase_6_live_status_design_publish_office_units_only, docs_superpowers_specs_2026_11_25_phase_6_live_status_design_live_subscription, docs_superpowers_plans_2026_11_25_phase_6_live_status_useofficelivestatus, docs_superpowers_plans_2026_11_25_phase_6_live_status_parseliverow, docs_superpowers_plans_2026_11_25_phase_6_live_status_applylivestatus [EXTRACTED 1.00]
- **Parallel-camera map alignment (lens, tile hook, metre conversion, same-frame sync)** — docs_superpowers_specs_2026_12_01_office_map_view_design_narrow_lens, docs_superpowers_specs_2026_12_01_office_map_view_design_tile_zoom_hook, docs_superpowers_specs_2026_12_01_office_map_view_design_north_south_conversion, docs_superpowers_specs_2026_12_01_office_map_view_design_map_metres, docs_superpowers_specs_2026_12_01_office_map_view_design_same_frame_drawing [EXTRACTED 1.00]
- **Manyata unit split pipeline (clip, allocate, copy leases, verify)** — docs_superpowers_specs_2026_11_24_manyata_unit_split_split_rule, docs_superpowers_specs_2026_11_24_manyata_unit_split_sutherland_hodgman, docs_superpowers_specs_2026_11_24_manyata_unit_split_largest_remainder, docs_superpowers_specs_2026_11_24_manyata_unit_split_lease_copy, docs_superpowers_specs_2026_11_24_manyata_unit_split_live_transform, docs_superpowers_specs_2026_11_24_manyata_unit_split_split_expected, docs_superpowers_specs_2026_11_24_manyata_unit_split_comparison_tolerances [EXTRACTED 1.00]
- **Password credential lifecycle (provision, reset, forced change, gate)** — knowledge_flows_company_provisioning_companies_route, knowledge_flows_password_reset_owner_password_route, knowledge_flows_password_reset_change_password_route, knowledge_flows_admin_sign_in_forced_change_gate, knowledge_flows_admin_sign_in_guardadmin, knowledge_decisions_security_model_password_only_sign_in [INFERRED 0.85]
- **Public visibility gate chain (company active, project public, paused site, documents)** — knowledge_flows_public_page_render_company_is_active, knowledge_flows_document_download_project_is_public, knowledge_flows_public_page_render_pausedsite, knowledge_flows_document_download_api_docs_route, knowledge_flows_subscription_lifecycle_cron_lifecycle [INFERRED 0.85]
- **Managed-office model pipeline (edit, load, scene, viewer, live status, revalidate)** — knowledge_flows_office_edit_model_tower_functions, knowledge_flows_office_units_leases_office_create_units, knowledge_flows_office_model_view_getofficemodel, knowledge_flows_office_model_view_buildscene, knowledge_flows_office_model_view_officeviewer, knowledge_flows_office_public_view_useofficelivestatus, knowledge_flows_office_public_view_revalidateofficepublic [INFERRED 0.85]
- **Three-deep gating of platform admin (proxy, layout, API re-check)** — knowledge_modules_proxy_and_tenancy_guardadmin, knowledge_modules_platform_console_platform_layout, knowledge_modules_admin_shell_dash_layout, knowledge_modules_api_admin_caller_member_recheck [EXTRACTED 1.00]
- **Unit status change database path (RLS, rank, BEFORE/AFTER triggers)** — knowledge_flows_unit_status_change_units_viewer_update, knowledge_modules_db_functions_project_rank, knowledge_modules_db_functions_units_before_write, knowledge_modules_db_functions_units_guard_viewer, knowledge_modules_db_functions_units_after_write [EXTRACTED 1.00]
- **Managed-office layered create flow (action, service, repository, DB function)** — knowledge_modules_office_createofficeprojectaction, knowledge_modules_office_office_projects_service, knowledge_modules_office_office_projects_repository, knowledge_modules_db_functions_office_create_project [EXTRACTED 1.00]
- **Office side tables sharing ownership-inherit trigger and project-scoped RLS** — knowledge_tables_public_office_blocks_office_blocks, knowledge_tables_public_office_buildings_office_buildings, knowledge_tables_public_office_floors_office_floors, knowledge_tables_public_office_projects_office_projects, knowledge_tables_public_office_blocks_office_inherit_ownership [EXTRACTED 1.00]
- **Inventory structure hierarchy: block -> building -> floor with company inheritance** — knowledge_tables_public_blocks_blocks, knowledge_tables_public_buildings_buildings, knowledge_tables_public_floors_floors, knowledge_tables_public_blocks_inherit_company_from_project [INFERRED 0.85]
- **Subscription lifecycle and company purge flow** — knowledge_tables_public_company_subscriptions_company_subscriptions, knowledge_tables_public_company_subscriptions_subscription_status_lifecycle, knowledge_tables_public_activity_log_lifecycle_cron, knowledge_tables_public_activity_log_activity_log, knowledge_tables_public_companies_hard_purge, knowledge_modules_uploads_purge_buckets [INFERRED 0.85]
- **Office status derivation: office_units.office_status -> units.status with guards** — knowledge_tables_public_office_units_office_status, knowledge_tables_public_office_units_office_units_sync_unit_status, knowledge_tables_public_units_units_guard_office_status, knowledge_tables_public_units_status, knowledge_tables_public_office_units_office_units_c_guard_viewer [EXTRACTED 1.00]
- **Private documents served through /api/docs signed URLs** — knowledge_tables_public_project_documents, knowledge_tables_public_unit_documents, knowledge_tables_public_project_documents_api_docs_route, knowledge_tables_public_project_documents_documents_bucket, knowledge_tables_public_project_documents_project_is_public [EXTRACTED 1.00]
- **Tables lacking a cross-tenant integrity guard** — knowledge_tables_public_phases_missing_inherit_company_trigger, knowledge_tables_public_project_members_cross_tenant_grant_gap, knowledge_tables_public_unit_landlords_missing_landlord_company_check, knowledge_tables_public_projects_update_check_company_gap [INFERRED 0.85]
- **NAVA four-colour brand palette** — docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__brick_grey, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__indian_red, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__pickle_red, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__forest_green [EXTRACTED 1.00]
- **NAVA visual identity system (logo, colour, type, usage rules)** — docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__logo_design_1_strategic_route, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__logo_design_2_aesthetic_route, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__colour_palette, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__brand_fonts, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__logo_clear_space, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__logo_greyscale_reverse [EXTRACTED 1.00]
- **NAVA North Bangalore project portfolio** — docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__nava_chikkaballapur, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__nava_harihara, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__nava_manchenahalli, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__nava_kandavara, docs_design_pdim_xplore_project_uploads_nava_brand_identity_design__2__nava_yerappanahalli [EXTRACTED 1.00]
- **Four-colour brand palette (Brick Grey, Indian Red, Pickle Red, Forest Green)** — docs_design_pdim_xplore_project_uploads_pasted_1780653048688_0_brick_grey, docs_design_pdim_xplore_project_uploads_pasted_1780653048688_0_indian_red, docs_design_pdim_xplore_project_uploads_pasted_1780653048688_0_pickle_red, docs_design_pdim_xplore_project_uploads_pasted_1780653048688_0_forest_green [EXTRACTED 1.00]
- **DJI aerial series documenting one plotted layout site across construction stages** — images_dji_20260209152615_0233_d, images_dji_20260511122243_0332_d, images_dji_20260511122708_0344_d, images_dji_20260511123345_0358_d [INFERRED 0.85]
- **Master site plan components: plot blocks, roads, amenities, utilities** — images_plot_view_west_plot_block, images_plot_view_east_plot_block, images_plot_view_road_network, images_plot_view_kids_play_area, images_plot_view_stp_transformer_yard, images_plot_view_green_facade_with_roof_top [EXTRACTED 1.00]

## Communities (173 total, 37 thin omitted)

### Community 0 - "Public Tenant Pages"
Cohesion: 0.06
Nodes (80): contentType, eyebrow, footerLine, GET(), middle, money(), revalidate, root (+72 more)

### Community 1 - "Admin Server Auth Core"
Cohesion: 0.06
Nodes (64): next, CompanyPage(), dynamic, KIND_LABEL, money(), PERIOD_LABEL, dynamic, EnquiriesPage() (+56 more)

### Community 2 - "Knowledge Base Flows"
Cohesion: 0.04
Nodes (74): UI/UX Flow and Screen Inventory (v1 spec), A9 Bulk Pricing Panel (single DB transaction), NAVA by Xsquared Brand Rules (DMNSN palette, DIN/Poppins, logo, Golden Ratio), Plot Status State Machine (available/booked/blocked), v1 RLS Policy Summary (anon INSERT-only leads), Three data-access patterns, Issue: owner can clear own must_change_password via members_owner_manage RLS, Multi-tenancy: one app, many companies, one subdomain each (+66 more)

### Community 3 - "Project Map (MapLibre)"
Cohesion: 0.05
Nodes (69): maplibre-gl, GeoTagModalProps, cameraMercator(), CameraPoint, FLOOR_PITCH, FLOOR_STACK, groundAnchorFor(), liftedCamera() (+61 more)

### Community 4 - "Site Plan Viewer"
Cohesion: 0.06
Nodes (60): PLAN_CHROME_CSS, clamp(), cleanPolygon(), Mat, matMul(), mPersp(), mRotX(), mRotZ() (+52 more)

### Community 5 - "v2 Foundation Schema"
Cohesion: 0.06
Nodes (60): public.company_is_active(), activity_log, activity_log_company_idx, activity_log_entity_idx, blocks_company, blocks_project_idx, blocks_touch, buildings_block_idx (+52 more)

### Community 6 - "Platform Company Ledger"
Cohesion: 0.08
Nodes (55): CompanyDetailPage(), dynamic, ProjectLite, Reading(), Section(), CompanyLedger(), Flag, flagsFor() (+47 more)

### Community 7 - "Admin Modules Docs"
Cohesion: 0.07
Nodes (53): Member invite flow, Admin Enquiries page (latest 300, scoped by company), Company, team, enquiries and landmarks pages (module), Company account page (subscription usage, limits, expiry), CompanyForm, EnquiryList (lead list), LandmarkManager (company-wide landmark CRUD), LandmarkPicker (MapLibre click-to-place map) (+45 more)

### Community 8 - "Office Model Service"
Cohesion: 0.06
Nodes (35): ProjectPage(), revalidate, sqftLabel(), Stat(), unitsLabel(), ExploreTile, ExploreTiles(), Props (+27 more)

### Community 9 - "Baseline Migration Tables"
Cohesion: 0.06
Nodes (51): archive.company_settings, archive.saas_leads, blocks_company, blocks_project_idx, blocks_touch, buildings_block_idx, buildings_company, buildings_phase_idx (+43 more)

### Community 10 - "Inventory Table Docs"
Cohesion: 0.06
Nodes (46): office_units table, area_is_typed flag / private.office_recompute_area, asking_deposit in whole months of rent (decision 36), office_create_units function, office_status (available/reserved/occupied/notice/blocked), office_units_a_ownership trigger (private.office_inherit_ownership), office_units_b_before_write trigger, office_units_c_guard_viewer trigger (+38 more)

### Community 11 - "Office Editor Service"
Cohesion: 0.09
Nodes (35): OfficeEditorRepository, amount(), applyFloorRange(), countsProblem(), createBlock(), createTower(), deleteBlock(), deleteTower() (+27 more)

### Community 12 - "Office Editor Actions UI"
Cohesion: 0.10
Nodes (47): BuildingsPanel(), go(), move(), BlockDetails(), Common, DetailsForm(), Field, FloorDetails() (+39 more)

### Community 13 - "Tenancy and SEO Docs"
Cohesion: 0.07
Nodes (52): App architecture (proxy -> public / admin / api -> Supabase), Admin login page (one-step email + password), Root 404 app/not-found.tsx, Supabase clients, shared queries and DB types (module), createBrowserClient(), createStaticClient() (anon, cookie-free), getProjectBundle() -> ProjectBundle, lib/queries.ts (shared read helpers, PROJECT_COLUMNS, UNIT_COLUMNS) (+44 more)

### Community 14 - "Office Editor and Leases UI"
Cohesion: 0.08
Nodes (37): LeaseDocuments(), upload(), EMPTY, Form, fromLease(), LeasePanel(), go(), save() (+29 more)

### Community 15 - "DB Functions and Roles Docs"
Cohesion: 0.08
Nodes (44): Team, invites and project roles (flow), Grant / change / revoke a project role (TeamManager.setRole), Per-project roles (project_members: viewer | editor | admin), What each rank may do (1 viewer .. 4 owner/staff), Unit status change (flow), RLS policy units_viewer_update (rank >= 1 may UPDATE), Admin inventory (module), Inventory page /admin/projects/{id}/inventory (+36 more)

### Community 16 - "Office Map View Camera"
Cohesion: 0.10
Nodes (33): OfficeMapView(), CameraCore, CameraEnv, CameraTarget, createCameraController(), start, LAWN, SvgScene() (+25 more)

### Community 17 - "SVG Renderer and Facade"
Cohesion: 0.11
Nodes (40): C, Land, Layer, PATH_DEFAULTS, ROAD_ORDER, roadWidthStep(), Slots, RenderInput (+32 more)

### Community 18 - "File Upload and Storage"
Cohesion: 0.09
Nodes (35): GET(), notFound(), runtime, staffCanRead(), POST(), runtime, DEFAULT_ACCEPT, FileUpload() (+27 more)

### Community 19 - "Create Project Form"
Cohesion: 0.08
Nodes (35): dynamic, NewProjectPage(), GeoTagButton(), GeoTagModal, Block(), CreateProject(), submit(), Kind (+27 more)

### Community 20 - "Managed Office Module Docs"
Cohesion: 0.09
Nodes (38): public.office_create_project(...), office_units_sync_unit_status(), Managed office, layered (module), buildScene(OfficeModel) -> Scene (lib/office/scene.ts), lib/office/camera.ts (fitCamera, nearestAngle, easing), renderer/camera-controller.ts (the glide), createOfficeProjectAction (server action), Editor panels: SiteSetup, BuildingsPanel, TowerPanel, OfficeFloorList, LevelDetails (+30 more)

### Community 21 - "Polygon Editor"
Cohesion: 0.10
Nodes (38): PolygonEditor(), addVertex(), cancelDraw(), clearSelection(), deleteUnits(), deleteVertex(), discardEdits(), enterView() (+30 more)

### Community 22 - "Scene and Landscape Builder"
Cohesion: 0.09
Nodes (32): ELEV_MIN, scalePoly(), translatePoly(), Box, circlePoly(), clipRoads(), clipSegment(), cross3() (+24 more)

### Community 23 - "Admin API Company Routes"
Cohesion: 0.09
Nodes (32): @supabase/supabase-js, dynamic, NewCompanyPage(), POST(), runtime, PATCH(), runtime, POST() (+24 more)

### Community 24 - "v1 Plots Design Docs"
Cohesion: 0.09
Nodes (39): API and Integration Design (v1 plots site), CRM Payload Structure (idempotent internal_id), POST /api/cron/retry-crm (Vercel Cron), Environment Variables (server-only vs NEXT_PUBLIC_), POST /api/leads/callback, POST /api/leads/site-visit, Mapbox GL JS and Directions API (landmark routes), POST /api/otp/send (+31 more)

### Community 25 - "Structure Editor UI"
Cohesion: 0.10
Nodes (21): react, rethinkSans, AddBuilding(), Confirm(), FootprintPad(), PAD_FALLBACK, GroupRow, GroupTable (+13 more)

### Community 26 - "Office Tables Migration"
Cohesion: 0.09
Nodes (37): landmarks_company_idx, public.companies, public.landmarks, office_blocks_a_ownership, office_blocks_b_touch, office_blocks_project_idx, office_buildings_a_ownership, office_buildings_b_touch (+29 more)

### Community 27 - "BookSFT Landing Demo"
Cohesion: 0.11
Nodes (29): BooksftLanding(), Plot42(), Turnstile(), TurnstileWindow, DemoPlan(), LeadForm(), submit(), State (+21 more)

### Community 28 - "Admin Dashboard Layout"
Cohesion: 0.09
Nodes (28): AdminLayout(), dynamic, NAV, rethinkSans, actAs(), ActingCompanyBar(), BarProps, enter() (+20 more)

### Community 29 - "Archive v1 Schema"
Cohesion: 0.07
Nodes (34): archive.admins, archive.callback_leads, archive.companies, archive.company_is_active(), archive.company_subscriptions, archive.enforce_publish_allowance(), archive.landmarks, archive.map_decorators (+26 more)

### Community 30 - "Unit Editing UI"
Cohesion: 0.10
Nodes (25): SignOutButton, AdminLoginPage(), handleSubmit(), CompanyForm(), save(), Field(), DeleteProject(), remove() (+17 more)

### Community 31 - "Package Dependencies"
Cohesion: 0.07
Nodes (35): leaflet, @supabase/ssr, tailwindcss, @tailwindcss/postcss, @types/leaflet, @types/node, @types/react, @types/react-dom (+27 more)

### Community 32 - "Inventory Table and Formatting"
Cohesion: 0.10
Nodes (26): react-dom, GeoTagButtonProps, BuildingLite, FloorLite, InventoryTable(), Row, SortKey, STATUS_ORDER (+18 more)

### Community 33 - "Known Issues and Flows"
Cohesion: 0.10
Nodes (28): A6 Polygon Mapping Tool (VIEW/DRAW/EDIT modes, Leaflet CRS.Simple), Known issues and gaps, Issue: live auto-grants new public objects to anon/authenticated, Issue: unit identifiers do not follow renames, Issue: migration history mismatch, Issue: plan-image rescale gaps (footprints not rescaled, rescale before upload), Issue: residential realtime is off (units not in supabase_realtime), Issue: Turnstile not verified server-side (+20 more)

### Community 34 - "Office Live Status"
Cohesion: 0.14
Nodes (23): vitest, PLAN_BASE, PLATE, plateFill(), ROOF, SELECT, base, useOfficeLiveStatus() (+15 more)

### Community 35 - "Landmark Routing"
Cohesion: 0.14
Nodes (26): Props, LandmarkRoute(), Props, NearbyPanel(), Props, reachText(), Glyph, LANDMARK_GLYPHS (+18 more)

### Community 36 - "Office Leases Service"
Cohesion: 0.13
Nodes (20): LEASE_DOCS_MAX_BYTES, LEASE_DOCS_MIME, leaseDocPath(), OfficeLeasesRepository, isRepoError(), readable(), addDocument(), BASES (+12 more)

### Community 37 - "Manyata Seed Builder"
Cohesion: 0.11
Nodes (19): allocate(), area(), clip(), clip_x(), exact_area(), find(), fit_seats(), floor_polygon() (+11 more)

### Community 38 - "Shared Query Types"
Cohesion: 0.17
Nodes (26): Props, Empty(), MappingShell(), PolygonEditor, Props, Surface, useWideEnough(), Actions (+18 more)

### Community 39 - "Floor List and Levels"
Cohesion: 0.11
Nodes (24): BuildingPanel(), buildingTitle(), deleteQuestion(), FloorList(), addFloors(), generate(), setKind(), setPlanDims() (+16 more)

### Community 40 - "Office Units Service"
Cohesion: 0.13
Nodes (20): OfficeUnitsRepository, BASES, count(), createUnits(), deleteUnit(), fail(), FIT_OUTS, money() (+12 more)

### Community 41 - "NAVA Brand Identity PDF"
Cohesion: 0.11
Nodes (27): Brand collaboration lockups (NAVA by Xsquared; NAVA Harihara / Harihara by NAVA), Brand fonts / typography system, Brick Grey (brand colour), Colour calibration (RGB / HEX / Pantone specs and 25% colour scale), NAVA colour palette, Agency IP and confidentiality notice, NAVA Brand Identity Design presentation (Jan 2025), Din (primary font, headlines and sub-headlines, design 1) (+19 more)

### Community 42 - "NAVA Brand PDF Copy"
Cohesion: 0.11
Nodes (27): Brand collaboration lockups (NAVA by Xsquared; NAVA Harihara / Harihara by NAVA), Brand fonts / typography system, Brick Grey (brand colour), Colour calibration (RGB / HEX / Pantone specs and 25% colour scale), NAVA colour palette, Agency IP and confidentiality notice, NAVA Brand Identity Design presentation (Jan 2025), Din (primary font, headlines and sub-headlines, design 1) (+19 more)

### Community 43 - "Units and Media Tables"
Cohesion: 0.07
Nodes (28): charge_overrides_company, enquiries_company_idx, enquiries_project_idx, private.inherit_company_from_unit(), private.units_after_write(), private.units_guard_viewer(), public.enquiries, public.landlords (+20 more)

### Community 44 - "Platform Company Forms"
Cohesion: 0.12
Nodes (24): EnterCompanyButton(), CopyButton(), CopyLink(), EnterButton(), Message(), Card(), CreateCompany(), Created (+16 more)

### Community 45 - "Structure and Projects Docs"
Cohesion: 0.13
Nodes (26): Admin projects: list, create, manage (module), buildLayers() (layer state derived from data, never stored), ChargesEditor (charge_templates CRUD), CreateProject (short create form), DeleteProject (typed confirmation), GeoTagModal / GeoTagButton (Pin to map, saves geo_bounds), Project manage screen /admin/projects/{id}, Project kind drives the manage screen (plotted | apartment | villa | mixed) (+18 more)

### Community 46 - "Tenant Proxy Routing"
Cohesion: 0.12
Nodes (25): Admin, bad(), generatePassword(), KINDS, optionalAmount(), optionalInt(), POST(), rollback() (+17 more)

### Community 47 - "Subscription Limit Triggers"
Cohesion: 0.10
Nodes (25): company_subscriptions_touch, map_decorators_company, map_decorators_project_idx, members_enforce_limit, private.enforce_member_limit(), private.enforce_project_limit(), private.projects_after_price_change(), project_documents_company (+17 more)

### Community 48 - "Unit Split Comparison Script"
Cohesion: 0.16
Nodes (20): BadInput, block(), _c(), check(), cmd_diff(), cmd_gen(), cmd_selftest(), csv_parts() (+12 more)

### Community 49 - "Unit Editor and Actions"
Cohesion: 0.12
Nodes (23): FIT_OUTS, num(), TYPES, UnitEditor(), go(), saveDetails(), refreshOfficePublicAction(), act() (+15 more)

### Community 50 - "Office Viewer State"
Cohesion: 0.18
Nodes (23): PICK_ATTR, Breadcrumb(), FloorSelector(), Legend(), OfficeViewer(), P3, Props, PublicOfficeShell() (+15 more)

### Community 51 - "Enquiry and Lead Routes"
Cohesion: 0.12
Nodes (18): saas_leads table, converted_company_id (lead became a tenant), marketing LeadForm, saas_leads.status (new/contacted/qualified/won/lost/converted), submission_events table, app/api/saas/lead/route.ts (rate-limit use), v1 check_submission_quota (not ported), Per-IP (HMAC ip_hash) rate limiting ledger (+10 more)

### Community 52 - "Team and Unit Pricing"
Cohesion: 0.11
Nodes (23): dynamic, TeamPage(), Props, Props, ROLES, TeamManager(), setRole(), Props (+15 more)

### Community 53 - "Live Unit Split Script"
Cohesion: 0.13
Nodes (15): allocate(), area_exact(), checksum(), clip_half_plane(), drop_dupes(), fix_seats(), is_current(), main() (+7 more)

### Community 54 - "SaaS Leads Admin"
Cohesion: 0.11
Nodes (22): dynamic, PlatformEnquiriesPage(), columnMissing(), DELETE(), PATCH(), refuseUnlessStaff(), runtime, serviceClient() (+14 more)

### Community 55 - "Visual Identity Design"
Cohesion: 0.11
Nodes (17): Acting-as Support Session (bsft_acting_company, coal treatment), Admin Hosts and Scope (adminScopeFromHost), Locked Unit Status Colours (available/booked/sold/blocked/negotiation), Performance Rules (revalidate + generateStaticParams), Current Public Routes, Supabase Client Patterns (static/server/browser), Two Admin Shells (.pl-shell / .ca-shell token blocks), Shell Deliverables (brand, collapsible sidebar, billing banner) (+9 more)

### Community 56 - "Company Admin Plan"
Cohesion: 0.10
Nodes (26): Core Stack (Next.js 16, React 19, Tailwind v4, Supabase, pnpm), elevated-plan-layer.ts (custom WebGL layer), Floor View as One Frame (tower cut + plan at altitude), Map View: one image + cutout (GeoTagModal, geo_bounds), Admin Polygon Mapping (Leaflet CRS.Simple, PolygonEditor), Pricing Convention (base rate excludes premiums, charge basis), ProjectMap (MapLibre GL + Maptiler), unit_shapes Polygon Coordinates (top-left origin, y down) (+18 more)

### Community 57 - "Office Schema Plan"
Cohesion: 0.12
Nodes (21): Office Data Flow (compound to views), Managed Office Database Schema, Office RLS Access Rules, Private lease-documents Bucket, office_blocks table (Building), office_buildings table (Tower), public.office_create_project function, public.office_create_unit function (+13 more)

### Community 58 - "Knowledge Check Script"
Cohesion: 0.08
Nodes (20): byId, covered, docs, errors, KB, LISTS, parsed, PATTERNS (+12 more)

### Community 59 - "Office Units SQL Functions"
Cohesion: 0.12
Nodes (12): public.office_create_project(), public.office_move_all(), public.office_set_floor_plan(), public.office_create_project(), public.office_create_units(), public.office_rename_unit(), public.office_set_tower_code(), public.office_update_unit_shape() (+4 more)

### Community 60 - "View in Map Design"
Cohesion: 0.17
Nodes (22): View in Map Implementation Plan, build_geo.py Manyata map position script, CSP connect-src tiles.openfreemap.org, map-frame.ts (makeMapFrame, sceneToMapFrame, mapCamera), /admin/projects/[id]/office/map page, OfficeMapView / OfficeMapShell, park.ts (convexHull, growConvex, clipLineToConvex, parkBoundary, clipToPark), prepareParallelMap() (parallel-map.ts) (+14 more)

### Community 61 - "Office Site SQL Functions"
Cohesion: 0.14
Nodes (12): private.office_refit_plan(), public.office_import_site_image(), public.office_replace_site_image(), public.office_set_grid(), public.office_set_scale(), private.office_refit_plan(), private.office_roads_map(), public.office_import_site_image() (+4 more)

### Community 62 - "Limits and Password Change"
Cohesion: 0.12
Nodes (18): ChangePasswordForm(), rethinkSans, ChangePasswordPage(), dynamic, POST(), runtime, POST(), runtime (+10 more)

### Community 63 - "Shape Pad Drawing"
Cohesion: 0.15
Nodes (16): Drag, gridLines(), PadOutline, Props, ShapePad(), key(), move(), up() (+8 more)

### Community 64 - "Floor Hover Summary"
Cohesion: 0.15
Nodes (17): FloorHoverCard(), num(), FloorHover, useFloorHover(), cardPosition(), FloorSummary, floorSummary(), RentFrom (+9 more)

### Community 65 - "Public API and Enquiry Docs"
Cohesion: 0.15
Nodes (21): Unit enquiry (flow), EnquiryForm (public callback / unit enquiry form), validateEnquiryTarget (pure target check), Unit status enum: available, booked, sold, blocked, negotiation, Public and infrastructure API routes (module), GET|POST /api/cron/lifecycle (daily suspend -> soft delete -> purge), POST /api/enquiries, POST /api/saas/lead (+13 more)

### Community 66 - "Site Plan Filters"
Cohesion: 0.16
Nodes (22): Props, Chip(), ChipGroup(), FilterBar(), PriceRange(), Props, areaBucketKey(), areaBucketLabel() (+14 more)

### Community 67 - "Office Planning Decisions"
Cohesion: 0.13
Nodes (19): Compound to Unit Reference Page, Phase 5 - Public View, Phase 6 - Hardening (live status, residential guard), CLAUDE.md Office Module Note and SVG Camera Allowance, office_status enum (available, reserved, occupied, notice, blocked), supabase_realtime Publication of office_units, units_guard_office_status trigger (Phase 6), Decisions, Assumptions and Open Questions (+11 more)

### Community 68 - "Phase 4 Units and Leases"
Cohesion: 0.15
Nodes (16): Phase 4 Units, Status and Leases Implementation Plan, private.lease_doc_project() storage path helper, office_create_units() DB function, office_delete_unit() (OFFICE:has_leases), GET /api/admin/office-docs/[id] lease document link, office-leases service (saveLease, endLease, documents), office_set_tower_code(), office-units repository / service / actions (+8 more)

### Community 69 - "Structure Tables Docs"
Cohesion: 0.15
Nodes (22): {block} token via private.compose_identifier, blocks table, GroupList.tsx (blocks and phases list editor), private.inherit_company_from_project trigger function, public.project_is_public() anon gate, building_kind enum (tower, villa, clubhouse, amenity), BuildingPanel.tsx / AddBuilding.tsx, buildings table (+14 more)

### Community 70 - "Office Tower SQL Functions"
Cohesion: 0.19
Nodes (13): private.office_inherit_ownership(), private.office_add_floors(), public.office_apply_floor_range(), public.office_create_tower(), public.office_delete_tower(), public.office_set_floor_count(), public.office_update_tower(), public.office_move_all() (+5 more)

### Community 71 - "Phase 2 Model Viewer Plan"
Cohesion: 0.19
Nodes (22): Managed Office Architecture, Base-Code Rules the Design Follows, lib/office Pure Maths Library, lib/office/queries.ts withPrivate flag, components/office/renderer (SvgScene, swappable drawing layer), Base Components Reused Unchanged, Office Routes (manage, staff view, lease doc link, public /plan), components/office/viewer (OfficeViewer and chrome) (+14 more)

### Community 72 - "Phase 0 Baseline Plan"
Cohesion: 0.12
Nodes (22): Managed Office Implementation Plan, Operator Workflow When Finished, Phase 0 - Know the Real Database, Phase 2 - The Model Viewer, Phase 3 - Editor: compound, buildings, towers, floors, Phase 4 - Units, Status, Leases, Residential Regression Check (repeat every phase), Vitest Tests for Pure Functions (+14 more)

### Community 73 - "Office 3D Realism Design"
Cohesion: 0.15
Nodes (19): Office 3D Building Detail (round 1) Implementation Plan, detailAlpha(), facadeStyle() blue / green / stone, mullionsAlong(), roofBoxes(), Office 3D Realism + Zoom Toward Cursor Implementation Plan, ELEV camera elevations, facade.ts maths (SUN, wallLight, wallColor, windowBand, windowAlpha, shadowPolygons) (+11 more)

### Community 74 - "Roads Seed Script"
Cohesion: 0.17
Nodes (9): clip_line(), clip_segment(), closed(), excluded(), length(), main(), simplify(), site_frame() (+1 more)

### Community 75 - "Phase 1 Foundations Plan"
Cohesion: 0.16
Nodes (20): Phase 1 - Foundations, Changes to the Base Code, and Why, Branching to Office Screens, Registering managed_office in Ten Kind Lists, Migration 1 - Enum Labels (managed_office, office), Decision 24: Additive Migrations Straight to Live, Checks Rolled Back, Decision 25: Deleting a Unit with a Lease Is Refused, Known Risks (+12 more)

### Community 76 - "Site Photos and Master Plan"
Cohesion: 0.11
Nodes (21): Drone aerial: plotted layout site with entrance road (hazy, earthwork stage), Entrance gate and walled approach road, Levelled red-earth plot blocks with internal road strips, Surrounding farmland with lake and hill on the horizon, Drone aerial: plotted layout with concrete internal roads, hill range and lake behind, Concrete internal roads and compound wall of the layout, Hill range, town and lake backdrop, Drone aerial: high wide view of the layout amid a patchwork of farmland (+13 more)

### Community 77 - "Project Map Module Docs"
Cohesion: 0.18
Nodes (19): GET /api/docs/[id] (signed URL for private documents), next.config.ts security headers and CSP (production only), public.company_is_active(company), public.project_is_public(project), Project map /map (module), altitude.ts (FLOOR_STACK, liftedCamera, groundAnchorFor), CutSection (tower stump / storey band), elevated-plan-layer.ts (custom WebGL layer, floor plan at altitude) (+11 more)

### Community 78 - "Office Editor State Rules"
Cohesion: 0.21
Nodes (14): OfficeEditor(), select(), growSpace(), num(), parsePreset(), presetRing(), tapSelection(), unitsTowerOnOpen() (+6 more)

### Community 79 - "Office Geometry and Units"
Cohesion: 0.24
Nodes (16): UnitsPanel(), create(), bbox(), clipX(), polygonArea(), signedArea(), splitPolygonX(), L (+8 more)

### Community 80 - "Phase 3 Editor Plan"
Cohesion: 0.22
Nodes (19): components/admin/office Editor Components, Phase 3 Editor Database Functions (office_set_grid ... office_set_floor_plan), Phase 3 Plan - Managed-office Editor, BuildingsPanel, Editor Repository, Service and Actions, web/lib/office/editor-state.ts (tool state machine), Phase 3 Global Constraints, LevelDetails (+11 more)

### Community 81 - "Phase 5 Public View"
Cohesion: 0.17
Nodes (16): Phase 5 Managed-office Public View Implementation Plan, office_deposit_months migration, Admin EnquiryList shows the unit name, officeAvailability() landing summary, public-unit.ts depositLabel() / isEnquiryOpen(), PublicOfficeShell client shell, validateEnquiryTarget(), viewForUnit() ?unit= deep link (+8 more)

### Community 82 - "Archive Plots Schema"
Cohesion: 0.11
Nodes (20): archive.landlords, archive.plot_charges, archive.plot_documents, archive.plot_images, archive.plot_landlords, archive.plots, archive_private.admin_can_access_plot(), archive_private.enforce_plot_landlord_company() (+12 more)

### Community 83 - "Tower Panel UI"
Cohesion: 0.16
Nodes (13): DEFAULT_PRESET, OutlineTools(), PresetFields(), Props, TowerPanel(), go(), save(), Preset (+5 more)

### Community 84 - "Tower Outline Maths"
Cohesion: 0.19
Nodes (15): cross(), distToSegment(), lShape(), nearestEdge(), outlineProblem(), place(), rectangle(), rotatePoly() (+7 more)

### Community 85 - "Office Review Fixes SQL"
Cohesion: 0.14
Nodes (8): private.office_leases_check_seats(), private.office_recompute_area(), public.office_delete_unit(), office_units_d_check_capacity, private.office_units_check_capacity(), private.office_leases_check_seats(), private.office_today(), private.office_units_check_capacity()

### Community 86 - "Unit Ownership Triggers"
Cohesion: 0.12
Nodes (19): charge_overrides_company, private.inherit_company_from_unit(), private.units_after_write(), private.units_guard_viewer(), public.unit_total_price(), unit_documents, unit_documents_company, unit_documents_unit_idx (+11 more)

### Community 87 - "Charges Editor"
Cohesion: 0.16
Nodes (15): basisOf(), ChargesEditor(), add(), save(), Draft, kindOf(), nextKey(), Shape (+7 more)

### Community 88 - "TypeScript Config"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 89 - "Design System Prototypes"
Cohesion: 0.17
Nodes (16): Core Components (buttons, inputs, filter chips, map pins, plot card), PDIM XPLORE Design System and UI/UX Blueprint v0.1, Golden Ratio and Spacing Scale, NAVA Brand Palette (Brick Grey, Indian Red, Pickle Red, Forest Green), OTP Verification Component, Screen Map (6 public P-screens, 11 admin A-screens), Typography: DIN (Barlow Semi Condensed) + Poppins, P0 Brochure Landing Prototype (+8 more)

### Community 90 - "Geo Seed Scripts"
Cohesion: 0.14
Nodes (6): corners(), main(), update_sql(), circle(), test_a_roundabout_survives_simplification(), test_clipping_keeps_a_loop_inside_the_site_closed()

### Community 91 - "Plan Viewer and Polygon Docs"
Cohesion: 0.22
Nodes (12): Polygon mapping editor (module), Mapping page /admin/projects/{id}/mapping, MappingShell (builds surfaces, hosts editor), PolygonEditor (Leaflet CRS.Simple polygon editor), Mapping surfaces (site plan + one per floor), Site plan viewer /plan (module), buildSurfaces / defaultSurface / matchesFilters (types.ts), site-plan geometry.ts (roundedPolygonPath, planMatrix, PERSPECTIVE) (+4 more)

### Community 92 - "Parallel Map Setup"
Cohesion: 0.18
Nodes (7): MAP_FOV, OFM_STYLE, ParallelMapLike, ParkMask, prepareParallelMap(), Hook, TileZoomHook

### Community 93 - "Office Projects Service"
Cohesion: 0.24
Nodes (10): createOfficeProjectAction(), NewOfficeProject, OfficeProjectsRepository, officeProjectsRepository(), RepoError, coordinate(), createOfficeProject(), CreateOfficeProjectInput (+2 more)

### Community 94 - "Geo Tag Modal"
Cohesion: 0.19
Nodes (16): Basemap, Corner, CORNERS, GeoTagModal(), commitWidth(), save(), track(), handleStyle() (+8 more)

### Community 95 - "Renderer Types and Trees"
Cohesion: 0.29
Nodes (5): SvgRenderer, Pt, Tree, Camera, toScreen()

### Community 96 - "Park Boundary Maths"
Cohesion: 0.26
Nodes (13): ensureCCW(), isCCW(), clipLineToConvex(), clipToPark(), convexHull(), cross(), growConvex(), insideConvex() (+5 more)

### Community 97 - "Map Frame Maths"
Cohesion: 0.17
Nodes (10): hasMapPosition(), makeMapFrame(), MapCam, MapFrame, MapFrameInput, mercX(), mercY(), Placeable (+2 more)

### Community 98 - "Landscaping and OSM Roads"
Cohesion: 0.23
Nodes (13): Office 3D Landscaping (round 2) Implementation Plan, build_roads.py OSM roads seed script, OpenStreetMap contributors credit on the 3D view, parseRoads(), perimeterRoad(), plantTrees(), office_projects.site_roads column, treeSlots() depth slots (+5 more)

### Community 99 - "Platform Navigation"
Cohesion: 0.17
Nodes (10): dynamic, PlatformLayout(), rethinkSans, Chevron(), ITEMS, PlatformNav(), signOut(), Props (+2 more)

### Community 100 - "Lifecycle Cron Route"
Cohesion: 0.17
Nodes (15): Db, dynamic, GET(), listPrefix(), log(), LogDetail, maxDuration, POST() (+7 more)

### Community 101 - "Public Unit Card"
Cohesion: 0.23
Nodes (13): CardEnquiry, FIT_OUT_LABEL, num(), rent(), TYPE_LABEL, UnitCard(), setStatus(), cardEnquiryMode() (+5 more)

### Community 102 - "Office Editor Repository"
Cohesion: 0.15
Nodes (14): BlockDetails, changed(), Done, done(), FloorDetails, FloorRange, NewTower, NO_ROWS (+6 more)

### Community 103 - "Project Reference (CLAUDE.md)"
Cohesion: 0.17
Nodes (12): company_is_active Public Gate (fail-open), Document Viewing via /api/docs/[id] (private bucket), Forced Password Change (members.must_change_password), Hard Rules, Multi-Tenant Subdomain Routing, PDIM XPLORE Project Reference (CLAUDE.md), proxy.ts guardAdmin gate and host rewrite, Public Enquiry Writes via service-role API routes (+4 more)

### Community 104 - "Unit Identifier Triggers"
Cohesion: 0.19
Nodes (10): private.compose_identifier(), private.inherit_company_from_project(), private.units_before_write(), private.compose_identifier(), private.units_before_write(), projects, projects_company_idx, public.project_is_public() (+2 more)

### Community 106 - "Phase 6 Live Status"
Cohesion: 0.25
Nodes (10): Phase 6 Live Status and Hardening Implementation Plan, applyLiveStatus(), parseLiveRow(), Inventory / Mapping redirect for office projects, revalidateOfficePublic() / publicProjectPath(), units_guard_office_status trigger (OFFICE:status_via_office), useOfficeLiveStatus hook, Phase 6 Live Status and Hardening Design (+2 more)

### Community 107 - "Phase 3 Editor Design"
Cohesion: 0.23
Nodes (10): private.office_geo_follow() (migration office_geo_follows_site), Phase 3 Managed-office Editor Design, Amenity tower flag (D15), buildScene per-floor rings and cumulative altitudes, Move all outlines (office_move_all), /admin/projects/[id]/office/edit editor route, Floor plan refit on outline change (D14), Two-click scale calibration (D6) (+2 more)

### Community 108 - "Submission Quota Tables"
Cohesion: 0.14
Nodes (7): archive.check_submission_quota(), archive.submission_events, public.submission_events, submission_events_created_idx, submission_events_device_idx, submission_events_ip_idx, submission_events_phone_idx

### Community 109 - "Landmark Manager"
Cohesion: 0.19
Nodes (11): Draft, EMPTY, LANDMARK_ICONS, LandmarkManager(), remove(), reset(), save(), LandmarkPicker (+3 more)

### Community 110 - "Site View and Policies"
Cohesion: 0.15
Nodes (7): Knowledge Base (knowledge/index.md, check.mjs), Managed-office Work (branch 3d-office-view), Office Status Invariants (office_units.office_status derives units.status), SitePlanViewer (image + SVG site view), Lenis Smooth Scroll Wiring, setVB(), zoomBy() viewBox zoom

### Community 111 - "Landing Prototype Panels"
Cohesion: 0.15
Nodes (9): Landmarks and OSRM Routing, Company-level Deliverables (logos, landmarks, leads), closePanel(), hideRoute(), openPanel(), renderPanel(), P2 Project Side Panel / Bottom Sheet, switchTab() (+1 more)

### Community 112 - "Members and Archive Docs"
Cohesion: 0.19
Nodes (11): archive.admins (v1 admin accounts), archive.plots (polygon y stored as Leaflet lat, origin bottom-left), archive_private helpers (is_admin, is_super_admin, admin_can_access_*), archive and archive_private schemas (v1 data), archive.submission_events (v1 rate-limit ledger), archive.rls_auto_enable() backing ensure_rls event trigger, admins_self_select RLS policy, public.admins view (v1 compat shim) (+3 more)

### Community 113 - "NAVA Logo and Colours"
Cohesion: 0.23
Nodes (12): NAVA wordmark logo, ink (dark brick-red) variant on transparent background, White logo asset (renders as blank white; white artwork for dark backgrounds), Brick Grey (brand colour, warm grey), Brand colour palette sheet (spectrum bar with four named swatches), Forest Green (brand colour, teal green), Indian Red (brand colour, rust red), Pickle Red (brand colour, deep red), Logo colourway sheet (wordmark on Brick Grey, Indian Red, Pickle Red, Forest Green panels) (+4 more)

### Community 114 - "Uploads and Storage Docs"
Cohesion: 0.21
Nodes (9): FileUpload component (only caller of upload-url), imageDims() in-browser image measurement, isSafePath / companyIdOf path validation, Path builders projectPath / floorPath / unitPath ({companyId}/...), storagePathOf, POST /api/storage/upload-url (signed upload URL), Uploads and storage layout (module), Six v1 storage buckets (never written or purged by v2) (+1 more)

### Community 115 - "Tenant Tables and RLS"
Cohesion: 0.20
Nodes (8): Storage RLS storage_v2_member_* / storage_v2_anon_read, companies table (tenant), companies_slug_reserved CHECK / RESERVED_COMPANY_SLUGS, tenantSeoFor() (lib/seo/site.ts), public.company_is_active() SECURITY DEFINER gate, landlords table (internal ownership metadata), landmarks table (company-wide points of interest), RLS helpers private.is_staff / member_company / is_owner_of / project_rank

### Community 117 - "Joint Sketch Layout"
Cohesion: 0.25
Nodes (11): Adjoining survey numbers (73, 74, 79/2, 79/3, 80/5, 81/2, 81/3, 82/1), Plotted layout joint sketch (CAD site plan, single sheet), Eastern plot block (separately numbered sites, roughly 1-54), Green facade with roof top (3.0 m x 12.27 m), Internal roads (9.0 m) and 12.0 m approach road, Kannada annotations in legacy font encoding (render as garbled glyphs), Park / amenity strip (water fountains, seaters, amphitheatre, kids play), Plot and boundary dimensions in metres (e.g. 9.00 x 18.60 sites, 107.46 / 116.38 boundaries) (+3 more)

### Community 118 - "Joint Sketch Copy"
Cohesion: 0.25
Nodes (11): Adjoining survey numbers (73, 74, 79/2, 79/3, 80/5, 81/2, 81/3, 82/1), Plotted layout joint sketch (CAD site plan, single sheet), Eastern plot block (separately numbered sites, roughly 1-54), Green facade with roof top (3.0 m x 12.27 m), Internal roads (9.0 m) and 12.0 m approach road, Kannada annotations in legacy font encoding (render as garbled glyphs), Park / amenity strip (water fountains, seaters, amphitheatre, kids play), Plot and boundary dimensions in metres (e.g. 9.00 x 18.60 sites, 107.46 / 116.38 boundaries) (+3 more)

### Community 119 - "Members and Activity Log SQL"
Cohesion: 0.20
Nodes (11): activity_log_company_idx, activity_log_entity_idx, members_company_idx, private.is_owner_of(), private.is_staff(), private.member_company(), private.project_rank(), project_members_member_idx (+3 more)

### Community 120 - "Database Types"
Cohesion: 0.18
Nodes (10): CompositeTypes, Constants, Database, DatabaseWithoutInternals, DefaultSchema, Enums, Json, Tables (+2 more)

### Community 121 - "Platform Home Page"
Cohesion: 0.27
Nodes (10): dynamic, FirstRun(), mapLimit(), MemberLite, PlatformPage(), ProjectLite, CompanyRow, daysUntil() (+2 more)

### Community 122 - "Office Brainstorm Decisions"
Cohesion: 0.22
Nodes (4): Managed Office Brainstorm, Xplore-PDIM v2 (BookSFT) Residential Base, Level Mapping (Compound/Building/Tower/Floor/Unit to existing tables), Residential Files Deliberately Left Alone

### Community 123 - "Manyata Unit Split Spec"
Cohesion: 0.33
Nodes (9): private.office_recompute_area(), Manyata Demo Modelled Unit Split Spec, Live-vs-expected comparison tolerances (agent C), Largest-remainder allocation of area and seats, Lease copy across parts with seats split, Live transform DO block (agent B), split_expected.json expected-result file, Sutherland-Hodgman band clip of the floor polygon (+1 more)

### Community 124 - "Lifecycle and Purge Docs"
Cohesion: 0.29
Nodes (9): BUCKETS: site-plans, floor-plans, media, documents (private), LEASE_DOCS_BUCKET (lease-documents, excluded from ALL_BUCKETS), PURGE_BUCKETS (ALL_BUCKETS + lease documents), activity_log table, /api/cron/lifecycle (suspend, soft-delete, purge), Company delete hard purge (auth.users deleted separately), health_runs table (foreign, service-role only), job_runs table (foreign, service-role only) (+1 more)

### Community 125 - "Lease Tables Docs"
Cohesion: 0.24
Nodes (9): businessToday() (Asia/Kolkata business day), must_change_password forced password change, GET /api/admin/office-docs/[id] (300 s signed link), office_lease_documents table (staff-only), office_leases_b_check_seats trigger (seat capacity, advisory lock), Current lease definition, listLeases / statusAdvice, office_leases table (staff-only lease records) (+1 more)

### Community 127 - "Charges Tables Docs"
Cohesion: 0.31
Nodes (7): charge_overrides table, refresh_unit_total (charge_overrides_after_write), public.unit_charges(unit) merge function, charge_basis (base, base_plus_charges), charge_kind enum (flat, per_sqft, percentage), charge_templates table, public.unit_total_price

### Community 128 - "Office Projects Table Docs"
Cohesion: 0.28
Nodes (9): Manyata demo seed (build_roads.py, office_demo_manyata_roads.sql), public.office_create_project / createOfficeProject, private.office_geo_map (geo_bounds follows site edits), office_projects table (compound-level settings), private.office_roads_map (roads follow the site frame), parseRoads (lib/office/landscape.ts), office_move_all / office_import_site_image / office_replace_site_image / office_set_grid / office_set_scale, site_m_per_px / site_scale_calibrated site scale (+1 more)

### Community 129 - "Site Plan Prototype Script"
Cohesion: 0.25
Nodes (4): applyFilters() size/facing dimming, BLOCKS parallelogram plot grid, openDrawer() plot drawer, plots list with interpolated polygons

### Community 130 - "Subscription Tables Docs"
Cohesion: 0.29
Nodes (7): archive.company_subscriptions (v1 billing, razorpay_*), company_subscriptions table, private.enforce_member_limit, private.enforce_project_limit, project_limit_mode (total | per_type), Subscription lifecycle: active -> suspended -> deleted -> purge, members_enforce_limit trigger

### Community 132 - "Charge Group List"
Cohesion: 0.39
Nodes (8): GroupList(), add(), deleteRow(), insertRow(), move(), remove(), rename(), updateRow()

### Community 133 - "update() scroll-progress animator"
Cohesion: 0.53
Nodes (6): floatLoop() continuous 3D hover, Hero Plane (aerial photo to site plan, docked 3D tilt), Manchanbale BY NAVA Lockup + XPLORE THE MAP CTA, Sticky Cinematic Stage (520vh scroll), update() scroll-progress animator, Six Surrounding Zoom-parallax Tiles

### Community 134 - "private.can_read_project / can_write_pro"
Cohesion: 0.40
Nodes (5): private.can_read_project / can_write_project, DELETE /api/admin/enquiries/[id] ignores project rank, enquiries table (buyer leads), /api/enquiries (service role, validation, per-IP HMAC rate limit), enquiry_kind enum (callback, site_visit, unit_enquiry)

### Community 135 - "booksft/layout.tsx"
Cohesion: 0.33
Nodes (3): metadata, plexMono, rethink

### Community 137 - "Aerial photo: layout under construction "
Cohesion: 0.40
Nodes (5): Aerial photo: rocky granite hill with boulders and scrub, Aerial photo: layout under construction at the foot of a rocky hill, Earthwork-stage layout with curving approach road and compound wall, Neighbouring developed layout with tree-lined roads and a building under construction, Rocky hill backdrop with distant lake and hills

### Community 138 - "office_demo_manyata.sql"
Cohesion: 0.50
Nodes (3): _blk, _flr, _twr

### Community 141 - "next.config.ts"
Cohesion: 0.50
Nodes (3): csp, nextConfig, securityHeaders

### Community 142 - "pnpm-workspace.yaml"
Cohesion: 0.50
Nodes (3): allowBuilds, sharp, ignoredBuiltDependencies

## Ambiguous Edges - Review These
- `Locked Unit Status Colours (available/booked/sold/blocked/negotiation)` → `Plot Status Mapped onto Brand Palette`  [AMBIGUOUS]
  docs/Design/pdim-xplore/project/index.html · relation: conceptually_related_to
- `Single-step Admin Sign-in (password only, no email)` → `OTP Verification Component`  [AMBIGUOUS]
  docs/Design/pdim-xplore/project/index.html · relation: conceptually_related_to
- `Palette: Emerald, Coal Black, Ivory` → `Company Admin Surface (product register)`  [AMBIGUOUS]
  PRODUCT.md · relation: conceptually_related_to
- `Typography: Rethink Sans + headline serif + mono data` → `Product Non-negotiables`  [AMBIGUOUS]
  PRODUCT.md · relation: conceptually_related_to
- `Next.js API Routes Over Supabase Edge Functions` → `v1 Tech Stack (Next.js, Supabase, Mapbox, Leaflet, Pannellum, Twilio)`  [AMBIGUOUS]
  docs/api-design.md · relation: conceptually_related_to
- `plots table (v1)` → `office_units table (Unit)`  [AMBIGUOUS]
  docs/managed-office/05-database-schema.md · relation: semantically_similar_to
- `supabase_realtime publication (office_units only)` → `SitePlanViewer subscribes to units but units is not published`  [AMBIGUOUS]
  knowledge/tables/public.units.md · relation: conceptually_related_to
- `Din (primary font, headlines and sub-headlines, design 1)` → `Gotham (primary font named in design 2)`  [AMBIGUOUS]
  docs/Design/pdim-xplore/project/uploads/NAVA-BRAND IDENTITY DESIGN (2).pdf · relation: conceptually_related_to
- `Western plot block (sites numbered 1-87)` → `Eastern plot block (separately numbered sites, roughly 1-54)`  [AMBIGUOUS]
  docs/Design/pdim-xplore/project/uploads/Nava Manchanabele Joint Sketch (2).pdf · relation: conceptually_related_to
- `Din (primary font, headlines and sub-headlines, design 1)` → `Gotham (primary font named in design 2)`  [AMBIGUOUS]
  docs/Design/pdim-xplore/project/uploads/nava-brand.pdf · relation: conceptually_related_to
- `Western plot block (sites numbered 1-87)` → `Eastern plot block (separately numbered sites, roughly 1-54)`  [AMBIGUOUS]
  images/Nava Manchanabele Joint Sketch (2).pdf · relation: conceptually_related_to
- `NAVA wordmark logo, ink (dark brick-red) variant on transparent background` → `White logo asset (renders as blank white; white artwork for dark backgrounds)`  [AMBIGUOUS]
  docs/Design/pdim-xplore/project/assets/logo-white.png · relation: conceptually_related_to
- `Entrance gate and walled approach road` → `Entrance approach road with gate`  [AMBIGUOUS]
  images/plot view.png · relation: semantically_similar_to

## Knowledge Gaps
- **135 isolated node(s):** `Public Enquiry Writes via service-role API routes`, `company_is_active Public Gate (fail-open)`, `Document Viewing via /api/docs/[id] (private bucket)`, `Office Status Invariants (office_units.office_status derives units.status)`, `Supabase Client Patterns (static/server/browser)` (+130 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 840 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **37 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Structure Editor UI` to `Public Tenant Pages`, `Admin Server Auth Core`, `Project Map (MapLibre)`, `Site Plan Viewer`, `Platform Company Ledger`, `Admin Modules Docs`, `Office Model Service`, `Office Editor Actions UI`, `Office Editor and Leases UI`, `Office Map View Camera`, `File Upload and Storage`, `Create Project Form`, `BookSFT Landing Demo`, `Admin Dashboard Layout`, `Unit Editing UI`, `Package Dependencies`, `Inventory Table and Formatting`, `Office Live Status`, `Landmark Routing`, `Shared Query Types`, `Floor List and Levels`, `Platform Company Forms`, `Unit Editor and Actions`, `Office Viewer State`, `Team and Unit Pricing`, `SaaS Leads Admin`, `Limits and Password Change`, `Shape Pad Drawing`, `Floor Hover Summary`, `Site Plan Filters`, `Tower Panel UI`, `Charges Editor`, `Geo Tag Modal`, `Platform Navigation`, `Public Unit Card`, `Landmark Manager`?**
  _High betweenness centrality (0.081) - this node is a cross-community bridge._
- **What connects `Public Enquiry Writes via service-role API routes`, `company_is_active Public Gate (fail-open)`, `Document Viewing via /api/docs/[id] (private bucket)` to the rest of the system?**
  _135 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Public Tenant Pages` be split into smaller, more focused modules?**
  _Cohesion score 0.05526512322628827 - nodes in this community are weakly interconnected._
- **Why does `next` connect `Admin Server Auth Core` to `Public Tenant Pages`, `Site Plan Viewer`, `Platform Company Ledger`, `booksft/layout.tsx`, `Office Model Service`, `Admin Modules Docs`, `app/layout.tsx`, `Office Editor Actions UI`, `next.config.ts`, `Office Editor and Leases UI`, `Office Map View Camera`, `File Upload and Storage`, `Create Project Form`, `Admin API Company Routes`, `Structure Editor UI`, `Admin Dashboard Layout`, `Unit Editing UI`, `Package Dependencies`, `Inventory Table and Formatting`, `Office Live Status`, `Shared Query Types`, `Platform Company Forms`, `Tenant Proxy Routing`, `Unit Editor and Actions`, `Office Viewer State`, `Enquiry and Lead Routes`, `Team and Unit Pricing`, `SaaS Leads Admin`, `Limits and Password Change`, `Charges Editor`, `Platform Navigation`, `Lifecycle Cron Route`, `Public Unit Card`, `Landmark Manager`, `Platform Home Page`?**
  _High betweenness centrality (0.055) - this node is a cross-community bridge._
- **Should `Admin Server Auth Core` be split into smaller, more focused modules?**
  _Cohesion score 0.061748195669607056 - nodes in this community are weakly interconnected._

### Low-confidence Hints
_AMBIGUOUS edges — the extractor was unsure. Verify before acting on these._

- **What is the exact relationship between `Locked Unit Status Colours (available/booked/sold/blocked/negotiation)` and `Plot Status Mapped onto Brand Palette`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **What is the exact relationship between `Single-step Admin Sign-in (password only, no email)` and `OTP Verification Component`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._