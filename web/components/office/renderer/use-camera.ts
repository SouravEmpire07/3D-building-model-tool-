'use client';

import { useMemo } from 'react';
import { clamp, ELEV_MAX, ELEV_MIN, ZOOM_MAX, ZOOM_MIN } from '@/lib/office/camera';
import type { Pt } from '@/lib/office/geometry';
import { followPivot, groundUnderCentre, zoomAt, type Camera } from '@/lib/office/projection';
import { createCameraController, type CameraCore, type CameraTarget } from './camera-controller';

/**
 * Camera input for the office viewer, outside React state so a drag or glide
 * re-renders the SVG, not the component tree. The glide itself lives in
 * `camera-controller.ts` (tested); this hook adds the browser clock and input:
 *
 * - drag orbits (yaw unbounded, elevation clamped); wheel and pinch zoom;
 * - a press that moves < 6 px is a tap, reported with its client point;
 * - any press or wheel during a glide interrupts it (the plan mix settles);
 * - goTo jumps instantly when the user prefers reduced motion (decision 28).
 */

export type { CameraTarget };

export type CameraController = CameraCore & {
  bind(el: HTMLElement, onTap: (x: number, y: number) => void): () => void;
};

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
      bind(el, onTap) {
        const pointers = new Map<number, { x: number; y: number }>();
        let drag: { x: number; y: number; yaw: number; elev: number; id: number; moved: number; pivot: Pt } | null = null;
        let pinch: { d: number; zoom: number } | null = null;

        const onChrome = (t: EventTarget | null) => t instanceof Element && !!t.closest('.ov-panel');
        const dist = () => {
          const [a, b] = [...pointers.values()];
          return Math.hypot(a.x - b.x, a.y - b.y) || 1;
        };
        /** Zoom to `zoom` about a client (page) point: the spot under it stays put. */
        const zoomAbout = (clientX: number, clientY: number, zoom: number) => {
          const r = el.getBoundingClientRect();
          const c = core.cam.current;
          core.set(zoomAt(c, { w: r.width, h: r.height }, clientX - r.left, clientY - r.top, clamp(zoom, ZOOM_MIN, ZOOM_MAX)));
        };

        const down = (e: PointerEvent) => {
          if (onChrome(e.target)) return;
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          core.interrupt();
          if (pointers.size === 2) {
            drag = null;
            pinch = { d: dist(), zoom: core.cam.current.zoom };
            return;
          }
          const c = core.cam.current;
          // Orbit about whatever is at the screen centre now (it may be far from the site origin after a zoom).
          drag = { x: e.clientX, y: e.clientY, yaw: c.yaw, elev: c.elev, id: e.pointerId, moved: 0, pivot: groundUnderCentre(c) };
          try { el.setPointerCapture(e.pointerId); } catch { /* capture unsupported */ }
        };
        const move = (e: PointerEvent) => {
          if (!pointers.has(e.pointerId)) return;
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch && pointers.size === 2) {
            const [a, b] = [...pointers.values()];
            zoomAbout((a.x + b.x) / 2, (a.y + b.y) / 2, pinch.zoom * (dist() / pinch.d));
            return;
          }
          if (!drag || e.pointerId !== drag.id) return;
          const dx = e.clientX - drag.x;
          const dy = e.clientY - drag.y;
          drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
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
          const tap = drag.moved < 6;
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

        el.addEventListener('pointerdown', down);
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', cancel);
        el.addEventListener('wheel', wheel, { passive: false });
        return () => {
          core.interrupt();
          el.removeEventListener('pointerdown', down);
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', cancel);
          el.removeEventListener('wheel', wheel);
        };
      },
    };
    // The initial camera only seeds the controller once; later props are ignored on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
