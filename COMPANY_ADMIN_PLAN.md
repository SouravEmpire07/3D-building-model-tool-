# Company admin — deliverables

Everything stated so far, in one place. Nothing here is built yet. We work through it in
order, one item at a time. `DESIGN.md` governs how it looks; `PRODUCT.md` what it is.

---

## A. Already decided (no further discussion needed)

- Unit **type** is a real reusable entity — define "2BHK Type A" once, stamp it on many units.
- **Parking** is an attribute on the unit (count + covered/open), not separate inventory.
- **Payment plans** are a project-level construction-linked schedule, shown per unit in rupees.
- **Amenities** come from a shipped base library *and* the client's own uploads.
- **Commercial** project type: placeholder only, not built.
- **Client-facing view** will be revamped separately — do not follow v1 for it.
- Brand: ivory ground, coal ink, emerald accent, no blue. Minimal copy. Collapsible sidebars.
- Polygon mapping keeps v1's interaction model, **without the rounded corners**.
- **Ownership is two separate facts**, never merged: a **landlord** owns the land (internal
  only, v1's colours + Site View, matters for plots) and an **allottee** bought the flat
  (on the unit page once booked or sold).
- **Blocks and phases both exist and are different.** A phase is a launch/sales window; a
  block is a physical group of towers. A unit can be in Phase 2, North Block.
- **Realtime sync** is restored in the polygon editor — two people mapping must not
  silently overwrite each other.
- Also in scope: **specifications table**, **possession date per tower**, **enquiries shown
  on the unit**, **activity log**.

---

## B. Deliverables

### 1. Shell
- [ ] Company admin rebuilt on the brand (ivory / coal / emerald), matching the console.
- [ ] Collapsible sidebar, collapse control top-right, cookie-persisted.
- [ ] Billing banner + suspension lock in the dashboard (v1 had it; v2 darks only the public site).

### 2. Company level
- [ ] **Logo uploads** — dark, white/mono, sublogo. *Nothing in v2 can upload a logo today.*
- [ ] Brand colours per company.
- [ ] Name, legal name, tagline.
- [x] Subdomain is **read-only here** — the super admin sets it at creation and it never
      changes. Shown so they know their address, never editable.
- [ ] Location: locality, area, state, state code, PIN.
- [ ] **Landmarks** — company-wide pool, with photo and custom-icon upload.
- [ ] **Leads** from the client's own public pages.

### 3. Project level

**Creation is step 0 and nothing more.** Type, name, address, location on a map, and the
general details. Then the project exists and they land in the manage screen. Everything
else is set up there, in layers, at their own pace.

Step 0 — create:
- [ ] Project type selector: plots · apartments · commercial (placeholder, not selectable).
- [ ] Name, project slug (the path segment — not the company subdomain).
- [ ] **Location picked by clicking a map** (v1), not latitude/longitude text boxes.
- [ ] The general details: description, RERA number.

Inside manage — everything below, each its own layer:
- [ ] **Draft / Published toggle**, enforced against the plan allowance.
- [ ] **Map view on/off toggle.**
- [ ] Project media: site plan, hero, thumbnail, brochure, floating plane, 6 surrounding tiles.
- [ ] **Pin to map**, with rotation, opacity, decorators, and the **brush cutout** editor.
- [ ] Landmarks per project, chosen from the company pool; adding one adds it to the pool.
- [ ] **Amenities** — place from the base library or upload, then polygon-map them.
- [ ] Project documents, incl. external links and typed kinds.
- [ ] Project-level gallery.

### 4. Plots
- [ ] Port v1's plot surface as-is — it was right.
- [ ] Rename "plot data" to **unit data** throughout. Fields to be agreed separately.
- [ ] Keep the **"no polygon" badge** and its jump-to-mapping link.
- [ ] Phase grouping, and the list filters v1 had (status, phase, facing, search).

### 5. Apartments
- [ ] **Buildings**: add, configure, name. Floors include basement, ground, typical, refuge, amenity.
- [ ] **Building polygon** on the site plan — same tool as plots.
- [ ] **Floor plan per floor**, uploaded and pinned; editable afterwards.
- [ ] **Multiple plan images per floor** — several unit plans composed into one floor.
- [ ] **Unit/floor mapping** constrained to the **building frame**, with the frame visible.
- [ ] **Edit the building's own polygon from inside the mapping tool** — extend or reshape without leaving.
- [ ] Brush + cutout available on unit/floor mapping, as on the site plan.
- [ ] No floor plan uploaded ⇒ greyed frame with polygons drawn on it.
- [ ] Top-down building renders draped on the map instead of the plot render.

### 6. Pricing
- [ ] **Charges editor** — label + ₹/sqft | % | flat. *The tables and RPC exist; no UI does.*
- [ ] Unit-level pricing and **multipliers**, applied to selected units or all (v1's bulk model).
- [ ] Bulk pricing that recomputes per unit from each unit's own area.
- [ ] Payment plan schedule (see A).

### 7. Media and documents
- [ ] Galleries at **project · building · block · unit** level.
- [ ] Documents at **project and unit** level.
- [ ] Bulk: attach one document to many units.

### 8. Admin unit view
- [ ] A full page per unit: specs, pricing breakdown, media, documents, status,
      **landlord(s)**, **allottee** once sold, **enquiries against it**, **activity log**.

### 9. Regressions to fix (v1 had these, v2 lost them)
- [ ] Fields the public site renders that nothing can write: `survey_number`,
      `site_dimension` (N/S/E/W), `boundaries_description`, `tile_images`.
- [ ] Bulk edit: pricing/charges, phase, width/depth, attach-document-to-many.
- [ ] 360 panorama **upload** (v2 accepts a URL string only).
- [ ] Landmark photo and custom icon upload.
add these as well
---

## C. Accepted from the proposals — now deliverables

- [ ] **Landlords** (land ownership, internal): per-company list with colours, many-to-many
      with units, striped fill for multi-owner, and v1's **Site View** page with its filters.
- [ ] **Allottee** on a booked/sold unit: who bought it, shown on the admin unit view.
- [ ] **Phases** (launch/sales window) *and* **blocks** (physical group) as separate levels.
- [ ] **Realtime sync** in the polygon editor.
- [ ] **Specifications table** — project or type level, published on the buyer's unit page.
- [ ] **Possession date per tower.**
- [ ] **Enquiries listed on the unit** they were raised against.
- [ ] **Activity log** surfaced — who changed what, and when.

### Still open, not accepted
- Construction progress updates with photos per tower — raised, not taken up.
- Downloadable per-unit cost sheet — raised, not taken up.

---

## D. Blocked on you

- The **logo files** (the slot is built and waiting).
- The **amenity asset library** — someone has to draw the base set (pool, park, clubhouse,
  play area, gym). Not something I can produce.
- The **unit data field list** — you said we would agree these separately.

---

## E. Suggested order

1. Charges editor + pricing — the biggest functional hole.
2. Company level: logos, branding, the fields with no writer.
3. Company admin on the brand + collapsible sidebar.
4. Project level: toggles, media, map pin picker, pin-to-map with rotation/decorators/cutout.
5. Plots parity with v1.
6. Apartments: buildings, floors, plans, frame-constrained mapping.
7. Admin unit view.
8. Galleries and documents at every level.
9. Amenities.
10. Payment plans.

