'use client';

import { useMemo } from 'react';
import { clamp, ELEV_MAX, ELEV_MIN, ZOOM_MAX, ZOOM_MIN } from '@/lib/office/camera';
import type { Pt } from '@/lib/office/geometry';
import { followPivot, groundUnderCentre, keepInside, orbitAt, panBy, zoomAt, type Camera, type GroundBox } from '@/lib/office/projection';
import { createCameraController, type CameraCore, type CameraTarget } from './camera-controller';

/**
 * Camera input for the office viewer, outside React state so a drag or glide
 * re-renders the SVG, not the component tree. The glide itself lives in
 * `camera-controller.ts` (tested); this hook adds the browser clock and input:
 *
 * - drag MOVES the model (as on a map); right-drag, or Shift / Ctrl + drag, orbits (yaw unbounded,
 *   elevation clamped); the wheel zooms at the pointer;
 * - two fingers: together they drag, spreading zooms, twisting turns, all about the fingers;
 * - user moves are kept over the site (`getBox`), so the model cannot be dragged out of sight;
 * - a press that moves < 6 px is a tap, reported with its client point;
 * - any press or wheel during a glide interrupts it (the plan mix settles);
 * - goTo jumps instantly when the user prefers reduced motion (decision 28).
 */

export type { CameraTarget };

export type CameraController = CameraCore & {
  bind(el: HTMLElement, onTap: (x: number, y: number) => void, getBox?: () => GroundBox | null): () => void;
};

/** A two-finger twist turns the model only after this much rotation (rad), so a plain pinch stays straight. */
const TWIST_START = 0.12;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function useCamera(initial: Camera): CameraController {
  return useMemo<CameraController>(() => {
    const core = createCameraController(initial, {
      now: () => performance.now(),
      raf: (cb) => requestAnimationFrame(cb),
      caf: (id) => cancelAnimationFrame(id),
      reducedMotion: prefersReducedMotion,
    });

    return {
      ...core,
      bind(el, onTap, getBox) {
        const pointers = new Map<number, { x: number; y: number }>();
        type Drag = { mode: 'pan' | 'orbit'; x: number; y: number; lastX: number; lastY: number; yaw: number; elev: number; id: number; moved: number; pivot: Pt };
        let drag: Drag | null = null;
        let pinch: { d: number; a: number; mx: number; my: number; twist: number; turning: boolean } | null = null;

        const onChrome = (t: EventTarget | null) => t instanceof Element && !!t.closest('.ov-panel');
        const two = () => {
          const [a, b] = [...pointers.values()];
          return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        };
        /** A user move, kept over the site so the model cannot be dragged out of sight. */
        const setLimited = (next: Camera) => {
          const box = getBox?.();
          core.set(box ? keepInside(next, core.cam.current, box) : next);
        };
        /** Zoom to `zoom` about a client (page) point: the spot under it stays put. */
        const zoomAbout = (clientX: number, clientY: number, zoom: number) => {
          const r = el.getBoundingClientRect();
          const c = core.cam.current;
          setLimited(zoomAt(c, { w: r.width, h: r.height }, clientX - r.left, clientY - r.top, clamp(zoom, ZOOM_MIN, ZOOM_MAX)));
        };

        const down = (e: PointerEvent) => {
          if (onChrome(e.target)) return;
          // Mouse: left drags the model, right turns it; other buttons do nothing.
          if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          core.interrupt();
          if (pointers.size === 2) {
            drag = null;
            pinch = { ...two(), twist: 0, turning: false };
            return;
          }
          const c = core.cam.current;
          const orbit = e.button === 2 || e.shiftKey || e.ctrlKey;
          // Orbit about whatever is at the screen centre now (it may be far from the site origin after a zoom).
          drag = {
            mode: orbit ? 'orbit' : 'pan', x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY,
            yaw: c.yaw, elev: c.elev, id: e.pointerId, moved: 0, pivot: groundUnderCentre(c),
          };
          try { el.setPointerCapture(e.pointerId); } catch { /* capture unsupported */ }
        };
        const move = (e: PointerEvent) => {
          if (!pointers.has(e.pointerId)) return;
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch && pointers.size === 2) {
            // Two fingers: moving them together drags, spreading zooms, twisting turns, all about the fingers.
            const now = two();
            const r = el.getBoundingClientRect();
            const vp = { w: r.width, h: r.height };
            const sx = now.mx - r.left;
            const sy = now.my - r.top;
            let c = panBy(core.cam.current, now.mx - pinch.mx, now.my - pinch.my);
            c = zoomAt(c, vp, sx, sy, clamp(c.zoom * (now.d / pinch.d), ZOOM_MIN, ZOOM_MAX));
            const da = Math.atan2(Math.sin(now.a - pinch.a), Math.cos(now.a - pinch.a));
            // Fingers never pinch perfectly straight: turn only once the twist is clearly meant.
            if (!pinch.turning) {
              pinch.twist += da;
              if (Math.abs(pinch.twist) > TWIST_START) pinch.turning = true;
            } else {
              c = orbitAt(c, vp, sx, sy, c.yaw + da, c.elev);
            }
            pinch = { ...pinch, ...now };
            setLimited(c);
            return;
          }
          if (!drag || e.pointerId !== drag.id) return;
          const dx = e.clientX - drag.x;
          const dy = e.clientY - drag.y;
          drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
          if (drag.mode === 'pan') {
            setLimited(panBy(core.cam.current, e.clientX - drag.lastX, e.clientY - drag.lastY));
            drag.lastX = e.clientX;
            drag.lastY = e.clientY;
            return;
          }
          core.set(followPivot({
            ...core.cam.current,
            yaw: drag.yaw + dx * 0.005,
            elev: clamp(drag.elev + dy * 0.004, ELEV_MIN, ELEV_MAX),
          }, drag.pivot));
        };
        const up = (e: PointerEvent) => {
          pointers.delete(e.pointerId);
          if (pointers.size < 2) pinch = null;
          if (!drag || e.pointerId !== drag.id) return;
          const tap = drag.mode === 'pan' && drag.moved < 6;
          try { el.releasePointerCapture(e.pointerId); } catch { /* already released */ }
          drag = null;
          if (tap) onTap(e.clientX, e.clientY);
        };
        const cancel = (e: PointerEvent) => {
          pointers.delete(e.pointerId);
          drag = null;
          pinch = null;
        };
        const wheel = (e: WheelEvent) => {
          if (onChrome(e.target)) return;
          e.preventDefault();
          core.interrupt();
          zoomAbout(e.clientX, e.clientY, core.cam.current.zoom * Math.pow(1.0016, -e.deltaY));
        };
        // Right-drag turns the model, so the browser menu must not open over the stage.
        const menu = (e: MouseEvent) => { if (!onChrome(e.target)) e.preventDefault(); };

        el.addEventListener('pointerdown', down);
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', cancel);
        el.addEventListener('wheel', wheel, { passive: false });
        el.addEventListener('contextmenu', menu);
        return () => {
          core.interrupt();
          el.removeEventListener('pointerdown', down);
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', cancel);
          el.removeEventListener('wheel', wheel);
          el.removeEventListener('contextmenu', menu);
        };
      },
    };
    // The initial camera only seeds the controller once; later props are ignored on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
