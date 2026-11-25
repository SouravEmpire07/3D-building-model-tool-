# 6. Decisions, assumptions and open questions

## Decided with the owner

| # | Question | Decision |
|---|---|---|
| 1 | What is the "Compound to Unit" reference? | The page at https://claude.ai/artifact/PviaGrqv8kAvMxKZx69oYS |
| 2 | How does managed office fit the base code? | A new project type inside the same app |
| 3 | How is the model drawn? | SVG, as the reference does. Three.js was considered and set aside; it can replace the drawing layer later |
| 4 | May the 3D-library rule in CLAUDE.md be changed? | The owner can authorise it. Not needed now, since SVG was chosen |
| 5 | Which statuses? | Available, Reserved, Occupied, Notice given, Blocked / fit-out, stored separately from residential |
| 6 | What is a unit? | A mix: whole floor, part floor, suite, open seating |
| 7 | How are seats tracked? | As counts per unit, not drawn desks |
| 8 | Which unit data? | Client and lease dates, rent and pricing, space specs, photos and documents |
| 9 | Who sees the model? | Staff and the public; lease and client details hidden from the public |
| 10 | How does the operator draw? | Both a blank grid with presets and tracing over an uploaded plan |
| 11 | How does "Notice given" look? | Occupied red with diagonal hatching. No new hue (DESIGN.md) |
| 12 | What does the public see per unit? | Asking rent, asking deposit, available-from date. **Seats occupied is staff-only**: per-unit occupancy tells competitors how full the building is |
| 13 | Who reads leases? | Editors and above (`can_write_project`). Viewers can change status but cannot see clients, rents or lease documents |
| 14 | Where does the tile go? | A new, separate "Managed office" tile. The disabled "Commercial" placeholder stays for shops and sale offices later |
| 15 | Enquiry form on the public office page? | Yes, per unit, reusing `EnquiryForm` (`enquiries.unit_id` already exists) |
| 16 | Test tool? | Add Vitest as a dev-only dependency for the pure maths in `lib/office/` |
| 17 | Viewer theme | Ivory brand palette only. No dark mode (DESIGN.md) |
| 18 | Phase 0 database access | The `xplore-supabase` MCP server (project `etwzcmtqprtoczxdkxga`), signed in with an Xplore-PDIM org account. Working since 23 Nov 2026 |
| 19 | Where does the code live? | Git clone `V2 (updated)\Xplore-PDIM`, branch `3d-office-view` (from `v2` @ `b59753a`, pushed to GitHub). One commit or more per phase. `Xplore-PDIM-2` is retired |
| 20 | Backend structure | Client → server → repository, **office code only**: screens call server actions, actions call services (rules), services call repositories (the only code that touches Supabase). Residential code keeps its direct-to-Supabase pattern, labelled "old pattern" in the knowledge base. Row-level security stays as a second lock |
| 21 | Project knowledge base | A `knowledge/` folder in the repo, written for Claude to grasp the architecture and data flow quickly. Covers the **whole app**, residential included. Built in Phase 0, updated at the end of every phase |
| 22 | Phase 0 check | One temporary Supabase branch, deleted after the baseline is compared (owner approved the hourly cost) |
| 23 | Working rhythm | One phase at a time; stop after each phase for the owner's go-ahead; questions asked one at a time; all code modular |
| 24 | Where do migrations from Phase 1 on go? | Straight to the live database (they are additive). Every check runs inside a transaction that is rolled back, so no test data is left. The two enum labels are permanent once added (23 Nov 2026) |
| 25 | Deleting a unit that still has a lease (was assumption D) | **Refused.** Lease history is kept; an editor removes the leases first. Deleting the whole project still removes everything |
| 26 | Fields at building, tower and floor level (was assumption F) | Keep the placeholders for now. The owner's real list arrives later as its own small migration |
| 27 | Demo data | A **real compound**. The owner supplies names, towers, floors per tower, how floors split into units, and optionally a site or floor plan image, before Phase 2 |
| 28 | Camera animation in the office viewer | **Allowed, office viewers only** (public and staff): hand-written SVG camera easing, no library, no canvas, reduced motion turns moves into jumps. Recorded in `CLAUDE.md` (23 Nov 2026) |
| 29 | Which Manyata does the demo show? | **The park as it is today (late 2026).** Positions from the owner's site plan where a building is unchanged; replaced or new blocks (D1/D2 rebuild, Gulmohar L4, Acacia M3 wings, NXT) placed approximately; availability from the owner's Oct-2026 list. Sources: the owner's files in `V2 (updated)uildingdocs\` plus web research, summarised in `V2 (updated)\managed-office-docs\manyata-research\` (kept outside the repo: the availability list is the owner's broker material) |
| 30 | How much of Manyata is filled in down to units? | **Whole park in 3D, full unit detail in about four buildings** (Elm C4 wings A/B, Teak G3 half floors, Cypress D4 part floors, Silver Fir L6). Every other building: one whole-floor unit per floor, available/occupied per the Oct-2026 list |
| 31 | Tenant names in demo leases | **Real tenant names from public reports** (owner's choice; the risk of pairing real names with invented terms was raised). Safeguard: every demo lease's notes say the terms are illustrative demo data, not the actual lease; leases stay staff-only |
| 32 | Which company owns the Manyata demo? | **A new neutral demo company, "Office Demo" (slug `office-demo`)**, created on the live database. The project stays an unpublished draft until the public view (Phase 5) |
| 33 | Unit detail in the rest of Manyata (24 Nov 2026) | **Every lettable tower is split into units, modelled by floor-plate size**: up to 40,000 sq ft per floor stays one unit, over 40,000 up to 60,000 becomes 2 parts, over 60,000 becomes 3 parts, cut across the longer side. The current tenant keeps every part (leases split by seats), so occupancy and lease history are unchanged. Rule: `docs/superpowers/specs/2026-11-24-manyata-unit-split.md`. Not a survey — no source has these layouts |
| 34 | Publishing an office project before this branch is deployed (25 Nov 2026) | **Manyata stays a draft until the branch is deployed** — production shares the database and does not understand office projects. Checks use a throwaway project published only for the check, then unpublished and deleted |
| 35 | Which office units take public enquiries? (25 Nov 2026) | **Available and notice given only.** Reserved, occupied and blocked units say "Not open for enquiries right now", and the enquiry route refuses them |
| 36 | What does the asking deposit mean? (25 Nov 2026) | **Whole months of rent, 0–36**, shown as "6 months' rent" (database check + editor label) |
| 37 | Which tables get live updates? (25 Nov 2026) | **Office units only.** Publishing residential `units` would switch the residential site view's live status on in production at once; not done |
| 38 | How is the residential status kept in step? (25 Nov 2026) | **A database rule plus closed screens**: only the office status may change an office unit's residential status (trigger `units_guard_office_status`); the residential Inventory and Mapping pages redirect office projects to their office screen |
| 39 | Fresh public pages (25 Nov 2026) | **Rebuilt on every office edit**, so a new visitor opens the current status; live updates carry it from there |

## Status colours

| Status | Colour | Source |
|---|---|---|
| Available | `#22c55e` green | Same as residential "available" |
| Reserved | `#f59e0b` amber | Same as residential "negotiation" |
| Occupied | `#ef4444` red | Same as residential "booked" |
| Notice given | `#ef4444` red, diagonal hatch | Decision 11. Legend shows the hatch swatch |
| Blocked / fit-out | `#9ca3af` grey | Same as residential "blocked" |
| Selected (any) | `#38b6ff` azure | Existing selection colour |

## Assumed defaults — confirm or correct

None open. D became decision 25, F became decision 26.

## Open questions

1. **Real field list** for building, tower and floor level. Not blocking: placeholders until then (decision 26).
2. **The real compound's details** for the demo (decision 27): Manyata Tech Park chosen; data gathered (decision 29). Remaining demo details are asked before Phase 2.

## Known risks

| Risk | Mitigation |
|---|---|
| Repo migrations do not match the live database | Phase 0 baseline before any change |
| SVG draws back-to-front; towers that wrap around each other can overlap wrongly | Acceptable for separate blocks; renderer is swappable |
| Two unlisted kind lists in API routes are easy to miss | Called out in the change list; checked in Phase 1 |
| Everything on `office_units` is public for published projects | Lease data and seat occupancy kept out of it (decision 12) |
| `/api/enquiries` has only a per-IP rate limit; Turnstile is not verified server-side | Per-unit office enquiries inherit the same gap as residential; fixing it is separate work |
| The editor is desktop-only | Same as the existing mapping screens; the viewer works on phones |
| Camera animation versus the "no canvas animation" rule | Authorised (decision 28): SVG only, no library, reduced-motion honoured; recorded in CLAUDE.md |

## Not in scope for the first release

- Individually drawn desks
- Non-block building shapes or imported 3D models
- Placing the office model on the real-world map
- Billing, invoicing or lease renewal reminders
