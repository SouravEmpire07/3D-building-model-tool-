import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { orderBackToFront, visibleWalls } from './massing';

const square: Pt[] = [[0, 0], [1, 0], [1, 1], [0, 1]];

describe('massing', () => {
  it('shows exactly the two walls facing the camera', () => {
    expect(visibleWalls(square, 0.3)).toHaveLength(2);
  });

  it('paints far buildings first', () => {
    const items: Pt[] = [[0, 10], [0, -10], [10, 0]];
    const order = orderBackToFront(items, (p) => p, 0);
    expect(order[0]).toEqual([0, -10]);
    expect(order[2]).toEqual([0, 10]);
  });

  it('orders by depth at yaw 2π+0.3 as at 0.3', () => {
    const items: Pt[] = [[0, -10], [0, 10], [10, 0]];
    const a = orderBackToFront(items, (p) => p, 0.3);
    const b = orderBackToFront(items, (p) => p, 2 * Math.PI + 0.3);
    expect(b).toEqual(a);
  });
});
