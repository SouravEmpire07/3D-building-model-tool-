import { easeInOutCubic, lerpCamera } from '@/lib/office/camera';
import type { Camera } from '@/lib/office/projection';

/**
 * Camera state and eased moves, free of React and of the real clock so the
 * glide logic can be tested. `use-camera.ts` wires it to the DOM.
 *
 * `mix` (0 = massing, 1 = flattened plan) always travels with a move. If the
 * user grabs the camera mid-glide, the camera stays where it is but `mix`
 * snaps to the move's target — otherwise the picture would freeze half-way
 * between massing and plan (other towers faded, labels hidden).
 */

export type CameraTarget = Partial<Camera> & { mix: number };

export type CameraEnv = {
  now: () => number;
  raf: (cb: (now: number) => void) => number;
  caf: (id: number) => void;
  reducedMotion: () => boolean;
};

export type CameraCore = {
  cam: { current: Camera };
  mix: { current: number };
  goTo(target: CameraTarget, durMs?: number): void;
  /** The user took over (drag, pinch, wheel): stop the glide, settle `mix`. */
  interrupt(): void;
  /** Set the camera directly (user input) and redraw. */
  set(next: Camera): void;
  subscribe(fn: () => void): () => void;
};

export function createCameraController(initial: Camera, env: CameraEnv): CameraCore {
  const cam = { current: initial };
  const mix = { current: 0 };
  const subs = new Set<() => void>();
  let frame: number | null = null;
  let targetMix: number | null = null;

  const emit = () => subs.forEach((fn) => fn());
  const cancel = () => {
    if (frame !== null) env.caf(frame);
    frame = null;
  };

  return {
    cam,
    mix,
    subscribe(fn) {
      subs.add(fn);
      return () => { subs.delete(fn); };
    },
    set(next) {
      cam.current = next;
      emit();
    },
    interrupt() {
      if (frame === null) return;
      cancel();
      if (targetMix !== null) mix.current = targetMix;
      targetMix = null;
      emit();
    },
    goTo(target, durMs = 780) {
      cancel();
      const from = { ...cam.current };
      const fromMix = mix.current;
      const to: Camera = { ...from, ...target };
      if (durMs <= 0 || env.reducedMotion()) {
        cam.current = to;
        mix.current = target.mix;
        targetMix = null;
        emit();
        return;
      }
      targetMix = target.mix;
      const t0 = env.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / durMs);
        const e = easeInOutCubic(t);
        cam.current = lerpCamera(from, to, e);
        mix.current = fromMix + (target.mix - fromMix) * e;
        emit();
        if (t < 1) frame = env.raf(step);
        else { frame = null; targetMix = null; }
      };
      frame = env.raf(step);
    },
  };
}
