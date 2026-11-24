import { describe, expect, it } from 'vitest';
import { createCameraController } from './camera-controller';

/** A fake animation clock: frames run only when the test steps them. */
function fakeEnv() {
  let t = 0;
  let queued: ((now: number) => void) | null = null;
  return {
    env: {
      now: () => t,
      raf: (cb: (now: number) => void) => { queued = cb; return 1; },
      caf: () => { queued = null; },
      reducedMotion: () => false,
    },
    step(ms: number) { t += ms; const cb = queued; queued = null; cb?.(t); },
    pending: () => queued !== null,
  };
}

const start = { yaw: 0, elev: 1, zoom: 1, tx: 0, ty: 0 };

describe('camera controller', () => {
  it('glides the camera and the plan mix together', () => {
    const f = fakeEnv();
    const c = createCameraController(start, f.env);
    c.goTo({ zoom: 5, mix: 1 }, 1000);
    f.step(500);
    expect(c.mix.current).toBeCloseTo(0.5, 6);
    f.step(500);
    expect(c.mix.current).toBe(1);
    expect(c.cam.current.zoom).toBe(5);
  });

  it('snaps the plan mix to its target when the user interrupts a glide', () => {
    const f = fakeEnv();
    const c = createCameraController(start, f.env);
    c.goTo({ zoom: 5, mix: 1 }, 1000);
    f.step(400);
    c.interrupt();
    expect(c.mix.current).toBe(1);
    expect(f.pending()).toBe(false);
  });

  it('jumps instantly when reduced motion is preferred', () => {
    const f = fakeEnv();
    const c = createCameraController(start, { ...f.env, reducedMotion: () => true });
    c.goTo({ zoom: 3, mix: 1 }, 1000);
    expect(c.cam.current.zoom).toBe(3);
    expect(c.mix.current).toBe(1);
  });
});
