import type { OfficeStatus } from '@/types/office';
import type { Scene } from './scene';
import { floorTally, OFFICE_STATUSES } from './status';

/**
 * Live status (Phase 6). The 3D views subscribe to office_units changes and keep
 * a map of unit → latest status; these pure rules turn a realtime row into that
 * map's entry and patch the server-built scene with it.
 */

/** A realtime office_units row as `{ unitId, status }`, or null if it is not a status for this project. */
export function parseLiveRow(row: unknown, projectId: string): { unitId: string; status: OfficeStatus } | null {
  if (!row || typeof row !== 'object') return null;
  const r = row as { unit_id?: unknown; project_id?: unknown; office_status?: unknown };
  if (typeof r.unit_id !== 'string' || !r.unit_id || r.project_id !== projectId) return null;
  if (!OFFICE_STATUSES.includes(r.office_status as OfficeStatus)) return null;
  return { unitId: r.unit_id, status: r.office_status as OfficeStatus };
}

/**
 * The scene with live statuses applied: each changed unit gets its new status and
 * its floor's tally is recounted. Untouched floors and towers are the same objects;
 * when nothing changes the same scene comes back. Unknown units are ignored.
 */
export function applyLiveStatus(scene: Scene, overrides: Record<string, OfficeStatus>): Scene {
  if (Object.keys(overrides).length === 0) return scene;
  let sceneChanged = false;
  const towers = scene.towers.map((t) => {
    let towerChanged = false;
    const floors = t.floors.map((f) => {
      if (!f.units.some((u) => overrides[u.id] && overrides[u.id] !== u.status)) return f;
      towerChanged = true;
      const units = f.units.map((u) => (overrides[u.id] && overrides[u.id] !== u.status ? { ...u, status: overrides[u.id] } : u));
      return { ...f, units, tally: floorTally(units.map((u) => u.status)) };
    });
    if (!towerChanged) return t;
    sceneChanged = true;
    return { ...t, floors };
  });
  return sceneChanged ? { ...scene, towers } : scene;
}

/**
 * True when the realtime channel has joined again after an earlier join: the
 * connection dropped (sleep, Wi-Fi) and came back, and the library does not
 * replay what was missed — so the view must catch up (it refreshes its server
 * data; the public pages are rebuilt on every office edit).
 */
export function isRejoin(status: string, joinedBefore: boolean): boolean {
  return status === 'SUBSCRIBED' && joinedBefore;
}
