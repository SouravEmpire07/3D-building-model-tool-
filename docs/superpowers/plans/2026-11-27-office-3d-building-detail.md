# Office 3D building detail (round 1) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Distinct automatic facade styles, mullions, a lobby band and rooftop plant on the office 3D buildings.

**Architecture:** Pure rules added to `web/lib/office/facade.ts` (unit-tested); `svg-renderer.ts` draws them, gated by on-screen size.

**Tech Stack:** TypeScript, SVG, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-27-office-3d-building-detail-design.md` (D1–D4)

## Global Constraints

- Styles `'blue' | 'green' | 'stone'`; name matching `/hotel|hilton|inn|convention/i` → `'stone'`; otherwise stable hash of the tower id: buckets 0–4 blue, 5–7 green, 8–9 stone (D2).
- Coloured (tinted / selected) floors: exact colour, no glass, no mullions (unchanged).
- Mullions ~3 m apart; lobby = ground floor (first floor in the tower's list) band taller and darker; 2–3 roof boxes 2–4 m tall, fully inside the roof outline (D3).
- New detail hidden below the window-band threshold; mullions and roof boxes need ≥ 12 px floor height on screen (D4).
- All new paths `pointer-events: none`; heights, picking, status colours unchanged. Commit trailer as usual; no push.

## Review Focus

1. A building whose roof outline is very thin or L-shaped → roof boxes still fully inside, or none (Task 1 test).
2. A wall shorter than the mullion spacing → no mullions, no crash (Task 1 test).
3. The same tower id always gets the same style across reloads (Task 1 test).
4. Tint on → tinted floors show no mullions (Task 2 browser check).
5. Overview zoom → no mullions or roof boxes drawn (Task 2 browser check).

---

### Task 1: Rules

**Files:** Modify `web/lib/office/facade.ts`, `web/lib/office/facade.test.ts`

**Produces:**
- `type FacadeStyle = 'blue' | 'green' | 'stone'`; `facadeStyle(id: string, name: string): FacadeStyle`
- `wallColor(light: number, style?: FacadeStyle): string` (default `'blue'`, existing callers unchanged); `wallFill(light, base, style?)`
- `glassColor(style: FacadeStyle): string`
- `windowBand(z0, z1, opts?: { style?: FacadeStyle; lobby?: boolean }): { lo; hi }` — stone narrower; lobby from near the ground to near the slab
- `mullionsAlong(a: Pt, b: Pt, spacing?: number): Pt[]` — interior points, none for walls shorter than the spacing
- `detailAlpha(floorPx: number): number` — 0 below 12, 1 from 15
- `roofBoxes(ring: Pt[], id: string, top: number): { ring: Pt[]; z0: number; z1: number }[]` — 2–3 boxes, each corner inside `ring`, heights 2–4 m, stable per id

- [ ] Failing tests: name rule (Hilton Garden Inn, Convention Centre → stone); same id → same style twice; over 1,000 synthetic ids the shares are within ±8% of 50/30/20; three styles give three different wall colours at the same light; stone band narrower than blue; lobby band taller than an ordinary band; `mullionsAlong` of a 10 m wall gives 2–3 interior points evenly spaced, of a 2 m wall none; `detailAlpha(11) === 0`, `(15) === 1`; `roofBoxes` of a 40 × 30 rectangle gives 2–3 boxes with every corner inside and heights within 2–4 m above `top`, same result twice; of a thin 40 × 2 strip every returned box is inside (possibly none).
- [ ] Run — FAIL; implement; run — PASS; commit `feat(office): facade styles, mullions, lobby and roof boxes (rules)`.

### Task 2: Drawing + checks

**Files:** Modify `web/components/office/renderer/svg-renderer.ts`; knowledge `flows/office-model-view.md`, `modules/office.md`

- [ ] Per tower `style = facadeStyle(t.id, t.name)`; walls `wallFill(light, base, style)`; glass `glassColor(style)`; band `windowBand(z0, z, { style, lobby: idx === 0 })`.
- [ ] Mullions: per floor, for each wall, vertical strokes from `lo` to `hi` at `mullionsAlong(a, b)`, one path per floor, opacity × `detailAlpha`, skipped on coloured floors.
- [ ] Roof boxes after the top plate: each box's visible walls (lit, neutral concrete) and its top, opacity × `detailAlpha`, `pointer-events:none`.
- [ ] `pnpm vitest run`, `tsc --noEmit` — PASS. Browser on Manyata: styles differ (Hilton / Convention Centre stone), mullions, lobby and roof boxes on zoom; tint and selection exact; clicks unchanged; overview without detail. Knowledge updated, strict check 0 errors. Commit `feat(office): building detail in the 3D view (styles, mullions, lobby, roof plant)`.
