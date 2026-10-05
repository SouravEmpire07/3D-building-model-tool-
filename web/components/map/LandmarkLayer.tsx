'use client';

import { useEffect, useRef } from 'react';
import maplibregl, { type Map as MlMap, type Marker } from 'maplibre-gl';
import type { Landmark } from '@/types/db';
import { LANDMARK_GLYPHS, normalizeLandmarkIcon } from '@/lib/map/landmark-icons';
import './landmark-pin.css';

interface Props {
  map: MlMap | null;
  landmarks: Landmark[];
  /** The landmark whose route is drawn, if any — it lifts, the rest recede. */
  activeId: string | null;
  onSelect: (landmark: Landmark) => void;
}

/**
 * Company landmarks as MapLibre markers. Imperative on purpose: markers live in
 * the map's own DOM overlay, not in React's tree, so this component renders
 * nothing and only reconciles the marker set.
 *
 * The project's own pin is drawn by ProjectMap — nothing here ever draws one at
 * the project's coordinate (v1 shipped a duplicate-pin bug exactly that way).
 */
export default function LandmarkLayer({ map, landmarks, activeId, onSelect }: Props) {
  const markers = useRef(new Map<string, { marker: Marker; el: HTMLElement }>());
  // Read through a ref so a new handler identity never rebuilds every marker.
  const select = useRef(onSelect);
  select.current = onSelect;

  // Rebuild only when the actual pins change, not on array identity churn.
  const key = landmarks
    .map((l) => `${l.id}:${l.latitude}:${l.longitude}:${l.icon ?? ''}:${l.name}`)
    .join('|');

  useEffect(() => {
    if (!map) return;

    for (const landmark of landmarks) {
      const lat = Number(landmark.latitude);
      const lng = Number(landmark.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const el = document.createElement('div');
      el.className = 'landmark-pin';
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', landmark.name);
      el.title = landmark.name;
      el.innerHTML = `
        <div class="landmark-pin__inner">
          <div class="landmark-pin__head">
            <span class="landmark-pin__icon">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"
                   aria-hidden="true">${LANDMARK_GLYPHS[normalizeLandmarkIcon(landmark.icon)].paths}</svg>
            </span>
          </div>
        </div>`;

      // An uploaded icon replaces the glyph. Built through the DOM, never string
      // interpolation, so a stored URL can't break out of the markup.
      if (landmark.custom_icon_url) {
        const slot = el.querySelector('.landmark-pin__icon');
        if (slot) {
          slot.innerHTML = '';
          const img = document.createElement('img');
          img.className = 'landmark-pin__custom';
          img.src = landmark.custom_icon_url;
          img.alt = '';
          img.draggable = false;
          slot.appendChild(img);
        }
      }

      const label = document.createElement('span');
      label.className = 'landmark-pin__label';
      label.textContent = landmark.name;
      el.appendChild(label);

      const fire = () => select.current(landmark);
      el.addEventListener('click', fire);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fire(); }
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([lng, lat])
        .addTo(map);
      markers.current.set(landmark.id, { marker, el });
    }

    const built = markers.current;
    return () => {
      built.forEach(({ marker }) => {
        try { marker.remove(); } catch { /* map already torn down */ }
      });
      built.clear();
    };
    // `key` covers the landmark contents; `landmarks` itself is read inside.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  useEffect(() => {
    markers.current.forEach(({ el }, id) => {
      el.classList.toggle('is-active', id === activeId);
      el.classList.toggle('is-dim', activeId !== null && id !== activeId);
    });
  }, [activeId, key]);

  return null;
}
