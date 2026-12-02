'use client';

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { cardPosition } from '@/lib/office/floor-summary';
import type { Scene, SceneFloor, SceneTower } from '@/lib/office/scene';
import { PICK_ATTR } from '../renderer/types';

export type FloorHover = { tower: SceneTower; floor: SceneFloor };

/**
 * Hover details (Dec 2026): which floor of the model the mouse is over, with no
 * click. The floor id drives the renderer's highlight; the card follows the
 * pointer and is moved imperatively, so a mouse move re-renders React only when
 * the floor under it changes.
 *
 * Mouse and pen only — a finger has no hover, and a touch must stay a tap or a
 * drag. Nothing shows while a button is held (that is a drag) or over a panel.
 */
export function useFloorHover(scene: Scene, enabled: boolean) {
  const [ids, setIds] = useState<{ towerId: string; floorId: string } | null>(null);
  const idsRef = useRef(ids);
  const cardRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const point = useRef({ x: 0, y: 0 });

  const set = useCallback((next: { towerId: string; floorId: string } | null) => {
    const cur = idsRef.current;
    if (cur?.floorId === next?.floorId && cur?.towerId === next?.towerId) return;
    idsRef.current = next;
    setIds(next);
  }, []);

  const place = useCallback(() => {
    const card = cardRef.current;
    const root = rootRef.current;
    if (!card || !root) return;
    const r = root.getBoundingClientRect();
    const at = cardPosition(
      { x: point.current.x - r.left, y: point.current.y - r.top },
      { w: card.offsetWidth, h: card.offsetHeight },
      { w: r.width, h: r.height },
    );
    card.style.transform = `translate(${Math.round(at.left)}px, ${Math.round(at.top)}px)`;
  }, []);

  const clear = useCallback(() => set(null), [set]);

  const onPointerMove = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return;
    rootRef.current = e.currentTarget;
    point.current = { x: e.clientX, y: e.clientY };
    const el = e.target instanceof Element ? e.target : null;
    if (!enabled || e.buttons !== 0 || !el || el.closest('.ov-panel')) { set(null); return; }
    const towerId = el.getAttribute(PICK_ATTR.tower);
    const floorId = el.getAttribute(PICK_ATTR.floor);
    set(towerId && floorId ? { towerId, floorId } : null);
    place();
  }, [enabled, place, set]);

  // The card mounts (or changes size) after the floor changes: place it before the browser paints.
  useLayoutEffect(() => { if (ids) place(); }, [ids, place]);

  // Looked up in the CURRENT scene, so a live status change updates an open card and a removed floor closes it.
  const hovered = useMemo<FloorHover | null>(() => {
    if (!enabled || !ids) return null;
    const tower = scene.towers.find((t) => t.id === ids.towerId);
    const floor = tower?.floors.find((f) => f.id === ids.floorId);
    return tower && floor ? { tower, floor } : null;
  }, [enabled, ids, scene]);

  // A wheel zoom moves the model under a still pointer, so it closes the card too; the next move reopens it.
  return { hovered, cardRef, clear, bind: { onPointerMove, onPointerLeave: clear, onPointerDown: clear, onWheel: clear } };
}
