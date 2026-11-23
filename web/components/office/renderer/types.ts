import type { Camera } from '@/lib/office/projection';
import type { Scene } from '@/lib/office/scene';
import type { View } from '@/lib/office/view-state';

/**
 * The renderer contract. Anything that can draw a `RenderInput` and report
 * picks through these data attributes can replace the SVG renderer
 * (decision 3: Three.js could slot in here later without touching data).
 */
export type RenderInput = {
  scene: Scene;
  camera: Camera;
  view: View;
  /** 0 = massing, 1 = the selected floor flattened into a plan. */
  planMix: number;
  tint: boolean;
  hoverFloorId: string | null;
};

/** Pickable elements carry these, read back through `elementFromPoint`. */
export const PICK_ATTR = { tower: 'data-tower', floor: 'data-floor', unit: 'data-unit' } as const;
