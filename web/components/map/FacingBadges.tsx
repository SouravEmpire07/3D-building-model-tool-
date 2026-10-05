'use client';

import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap, type Marker } from 'maplibre-gl';
import type { Facing } from '@/types/db';
import type { LngLat } from '@/lib/geo';
import { groundAnchorFor } from './altitude';

/**
 * N / E / S / W around the selected unit, on the plan.
 *
 * In this market facing is not a nice-to-have — it is the second question after
 * price, and a plan with the cardinals marked answers it without a sentence.
 * The direction(s) the unit is recorded as facing light up; the other three
 * stay as quiet reference points, which is what makes the lit one mean
 * something.
 *
 * The badges are placed at the CARDINAL EDGE MIDPOINTS of the unit's bounding
 * box (the parent projects them), not at its polygon corners: on a rectangle
 * the corners are the NE/SE/SW/NW diagonals, so a corner-mounted "N" would be
 * pointing north-east and the whole claim would be off by 45°.
 *
 * Markers, so the tokens inside are reset to the light palette by map-chrome —
 * every colour in `.map-facing-badge` is a literal for that reason. And, as
 * with every marker in this codebase: no transform on the root element, ever.
 *
 * ALTITUDE. A Marker takes a lng/lat and nothing else, so once the floor plan
 * is drawn ninety metres up the badges would be left on the grass underneath
 * the tower. `altitude` fixes that without giving up the Marker: each badge is
 * placed at the GROUND point that projects to the same screen pixel as the
 * lifted anchor — its shadow along the camera ray — and re-placed whenever the
 * camera moves. Exact, not approximate: the renderer treats mercator x/y/z as
 * one Euclidean space, so that ray really is a straight line. When the camera
 * drops below the floor there is no shadow, and the badges hide rather than lie.
 */

export type Cardinal = 'N' | 'E' | 'S' | 'W';

export interface FacingAnchor {
  dir: Cardinal;
  at: LngLat;
}

interface Props {
  map: MlMap | null;
  anchors: FacingAnchor[];
  /** The unit's recorded facing — 'North-East' lights both N and E. */
  facing: Facing | null;
  /** Metres above the ground the anchors really sit at. 0 for a site plan. */
  altitude?: number;
}

const LABEL: Record<Cardinal, string> = { N: 'North', E: 'East', S: 'South', W: 'West' };

function litDirections(facing: Facing | null): Set<Cardinal> {
  if (!facing) return new Set();
  const out = new Set<Cardinal>();
  for (const part of facing.split('-')) {
    const c = part.trim().charAt(0).toUpperCase();
    if (c === 'N' || c === 'E' || c === 'S' || c === 'W') out.add(c);
  }
  return out;
}

export default function FacingBadges({ map, anchors, facing, altitude = 0 }: Props) {
  const markers = useRef<Marker[]>([]);
  const key = anchors.map((a) => `${a.dir}:${a.at[0].toFixed(7)},${a.at[1].toFixed(7)}`).join('|');

  useEffect(() => {
    if (!map || anchors.length === 0) return;
    const lit = litDirections(facing);

    markers.current = anchors.map((a) => {
      const el = document.createElement('div');
      el.className = `map-facing-badge${lit.has(a.dir) ? ' is-on' : ''}`;
      el.setAttribute('aria-hidden', 'true');
      el.title = lit.has(a.dir) ? `Faces ${LABEL[a.dir]}` : LABEL[a.dir];
      const chip = document.createElement('span');
      chip.className = 'map-facing-badge__chip';
      chip.textContent = a.dir;
      el.appendChild(chip);
      return new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(a.at).addTo(map);
    });

    const built = markers.current;

    // Only pay for the per-frame reposition when there is height to correct.
    const place = altitude > 0.5
      ? () => {
          built.forEach((m, i) => {
            const shadow = groundAnchorFor(map, anchors[i].at, altitude);
            const el = m.getElement();
            if (!shadow) { el.style.visibility = 'hidden'; return; }
            el.style.visibility = '';
            m.setLngLat(shadow);
          });
        }
      : null;
    if (place) {
      place();
      map.on('move', place);
    }

    return () => {
      if (place) map.off('move', place);
      built.forEach((m) => { try { m.remove(); } catch { /* map already gone */ } });
      markers.current = [];
    };
    // `key` stands in for `anchors`, which is a fresh array every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key, facing, altitude]);

  return null;
}
