import { describe, expect, it } from 'vitest';
import { publicPagesToRebuild, publicProjectPath } from './public-path';

describe('publicProjectPath', () => {
  it("is the project's internal public route (behind the proxy rewrite)", () =>
    expect(publicProjectPath('office-demo', 'manyata-tech-park')).toBe('/office-demo/manyata-tech-park'));
  it('refuses an empty slug', () => {
    expect(() => publicProjectPath('', 'park')).toThrow();
    expect(() => publicProjectPath('acme', '')).toThrow();
  });
});

describe('publicPagesToRebuild', () => {
  it('is the landing page and the 3D plan page (the pages that show status)', () =>
    expect(publicPagesToRebuild('office-demo', 'park')).toEqual(['/office-demo/park', '/office-demo/park/plan']));
});
