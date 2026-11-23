'use client';

import { useMemo, useRef } from 'react';
import { clamp, easeInOutCubic, ELEV_MAX, ELEV_MIN, lerpCamera, ZOOM_MAX, ZOOM_MIN } from '@/lib/office/camera';
import type { Camera } from '@/lib/office/projection';

/**
 * Camera state and input for the office viewer, outside React state so a drag
 * or glide re-renders the SVG, not the component tree.
 *
 * - drag orbits (yaw unbounded, elevation clamped); wheel and pinch zoom;
 * - a press that moves < 6 px is a tap, reported with its client point;
 * - goTo glides with a cubic ease (hand-written rAF, decision 28) and jumps
 *   instantly when the user prefers reduced motion.
 */

export type CameraTarget = Partial<Camera> & { mix: number };

export type CameraController = {
  cam: { current: Camera };
  mix: { current: number };
  goTo(target: CameraTarget, durMs?: number): void;
  subscribe(fn: () => void): () => void;
  bind(el: HTMLElement, onTap: (x: number, y: number) => void): () => void;
};

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

export function useCamera(initial: Camera): CameraController {
  const cam = useRef<Camera>(initial);
  const mix = useRef(0);
  const raf = useRef<number | null>(null);
  const subs = useRef(new Set<() => void>());

  return useMemo<CameraController>(() => {
    const emit = () => subs.current.forEach((fn) => fn());
    const stop = () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
      raf.current = null;
    };

    return {
      cam,
      mix,
      subscribe(fn) {
        subs.current.add(fn);
        return () => { subs.current.delete(fn); };
      },
      goTo(target, durMs = 780) {
        stop();
        const from = { ...cam.current };
        const fromMix = mix.current;
        const to: Camera = { ...from, ...target };
        if (durMs <= 0 || prefersReducedMotion()) {
          cam.current = to;
          mix.current = target.mix;
          emit();
          return;
        }
        const t0 = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - t0) / durMs);
          const e = easeInOutCubic(t);
          cam.current = lerpCamera(from, to, e);
          mix.current = fromMix + (target.mix - fromMix) * e;
          emit();
          raf.current = t < 1 ? requestAnimationFrame(step) : null;
        };
        raf.current = requestAnimationFrame(step);
      },
      bind(el, onTap) {
        const pointers = new Map<number, { x: number; y: number }>();
        let drag: { x: number; y: number; yaw: number; elev: number; id: number; moved: number } | null = null;
        let pinch: { d: number; zoom: number } | null = null;

        const onChrome = (t: EventTarget | null) => t instanceof Element && !!t.closest('.ov-panel');
        const dist = () => {
          const [a, b] = [...pointers.values()];
          return Math.hypot(a.x - b.x, a.y - b.y) || 1;
        };

        const down = (e: PointerEvent) => {
          if (onChrome(e.target)) return;
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          stop();
          if (pointers.size === 2) {
            drag = null;
            pinch = { d: dist(), zoom: cam.current.zoom };
            return;
          }
          drag = { x: e.clientX, y: e.clientY, yaw: cam.current.yaw, elev: cam.current.elev, id: e.pointerId, moved: 0 };
          try { el.setPointerCapture(e.pointerId); } catch { /* capture unsupported */ }
        };
        const move = (e: PointerEvent) => {
          if (!pointers.has(e.pointerId)) return;
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch && pointers.size === 2) {
            cam.current = { ...cam.current, zoom: clamp(pinch.zoom * (dist() / pinch.d), ZOOM_MIN, ZOOM_MAX) };
            emit();
            return;
          }
          if (!drag || e.pointerId !== drag.id) return;
          const dx = e.clientX - drag.x;
          const dy = e.clientY - drag.y;
          drag.moved = Math.max(drag.moved, Math.abs(dx) + Math.abs(dy));
          cam.current = {
            ...cam.current,
            yaw: drag.yaw + dx * 0.005,
            elev: clamp(drag.elev + dy * 0.004, ELEV_MIN, ELEV_MAX),
          };
          emit();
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
          stop();
          cam.current = { ...cam.current, zoom: clamp(cam.current.zoom * Math.pow(1.0016, -e.deltaY), ZOOM_MIN, ZOOM_MAX) };
          emit();
        };

        el.addEventListener('pointerdown', down);
        el.addEventListener('pointermove', move);
        el.addEventListener('pointerup', up);
        el.addEventListener('pointercancel', cancel);
        el.addEventListener('wheel', wheel, { passive: false });
        return () => {
          stop();
          el.removeEventListener('pointerdown', down);
          el.removeEventListener('pointermove', move);
          el.removeEventListener('pointerup', up);
          el.removeEventListener('pointercancel', cancel);
          el.removeEventListener('wheel', wheel);
        };
      },
    };
  }, []);
}
