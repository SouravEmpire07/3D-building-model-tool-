import type { Pt } from './geometry';
import type { SceneTower } from './scene';

/**
 * A run of consecutive floors with the same outline, drawn as one block of
 * walls. A uniform tower is one slab (as before Phase 3); a podium with a tower
 * above is two. Fewer slabs = fewer SVG paths per frame.
 */
export type Slab = { ring: Pt[]; z0: number; z1: number; floorIds: string[] };

function sameRing(a: Pt[], b: Pt[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i][0] - b[i][0]) > 1e-6 || Math.abs(a[i][1] - b[i][1]) > 1e-6) return false;
  }
  return true;
}

export function slabsOf(t: SceneTower): Slab[] {
  const out: Slab[] = [];
  for (const f of t.floors) {
    const last = out[out.length - 1];
    if (last && sameRing(last.ring, f.ring) && Math.abs(last.z1 - f.z0) < 1e-6) {
      last.z1 = f.z;
      last.floorIds.push(f.id);
    } else {
      out.push({ ring: f.ring, z0: f.z0, z1: f.z, floorIds: [f.id] });
    }
  }
  return out;
}
