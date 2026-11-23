import { describe, expect, it } from 'vitest';
import { floorTally } from '@/lib/office/status';
import { PLAN_BASE, plateFill, PLATE, ROOF, SELECT } from './plate-fill';

const base = { isSel: false, isTop: false, planMix: 0, tint: false, tally: floorTally(['occupied']) };

describe('plateFill', () => {
  it('highlights the hovered or selected plate in azure in the massing view', () => {
    expect(plateFill({ ...base, isSel: true })).toBe(SELECT);
  });

  it('puts a neutral base under the plan so status colours read true', () => {
    expect(plateFill({ ...base, isSel: true, planMix: 1 })).toBe(PLAN_BASE);
    expect(plateFill({ ...base, isSel: true, planMix: 0.3 })).toBe(PLAN_BASE);
  });

  it('uses roof and plate greys otherwise, and the availability tint when asked', () => {
    expect(plateFill({ ...base, isTop: true })).toBe(ROOF);
    expect(plateFill(base)).toBe(PLATE);
    expect(plateFill({ ...base, tint: true })).toBe('#ef4444');
    expect(plateFill({ ...base, tint: true, tally: floorTally([]) })).toBe(PLATE);
  });
});
