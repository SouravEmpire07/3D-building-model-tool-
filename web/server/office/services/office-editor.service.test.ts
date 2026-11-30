import { describe, expect, it } from 'vitest';
import { bbox, type Pt } from '@/lib/office/geometry';
import { rectangle, toPx } from '@/lib/office/outline';
import type { OfficeEditorRepository } from '../repositories/office-editor.repository';
import type { RepoError } from '../repositories/office-projects.repository';
import {
  applyFloorRange, createTower, readable, replaceSiteImage, setFloorCount, setGrid,
} from './office-editor.service';

/** A repository that records every call and answers with `reply`. */
function fakeRepo(reply: unknown = undefined) {
  const calls: { name: string; args: unknown[] }[] = [];
  const repo = new Proxy({}, {
    get: (_t, name: string) => async (...args: unknown[]) => {
      calls.push({ name, args });
      return typeof reply === 'function' ? (reply as (n: string) => unknown)(name) : reply;
    },
  }) as OfficeEditorRepository;
  return { repo, calls };
}

const bowtie: Pt[] = [[0, 0], [10, 10], [10, 0], [0, 10]];
const tower = (footprint: Pt[]) => ({
  projectId: 'p1', blockId: null, name: 'Teak', kind: 'tower' as const, footprint,
  floorHeightM: 4, basements: 1, above: 9,
});

describe('office editor service', () => {
  it('refuses a self-crossing outline', async () => {
    const { repo, calls } = fakeRepo({ id: 'b1' });
    const r = await createTower(repo, tower(bowtie));
    expect(r).toEqual({ ok: false, error: 'The outline crosses itself.' });
    expect(calls).toHaveLength(0);
  });

  it('passes a valid tower through in site pixels', async () => {
    const { repo, calls } = fakeRepo({ id: 'b1' });
    const r = await createTower(repo, tower(toPx(rectangle(20, 30, 0, [100, 100]), 0.1)));
    expect(r).toEqual({ ok: true, data: { id: 'b1' } });
    const row = calls[0].args[0] as { footprint: Pt[] };
    const b = bbox(row.footprint);
    expect([b.x1 - b.x0, b.y1 - b.y0]).toEqual([200, 300]);
  });

  it('refuses a zero-height floor', async () => {
    const { repo, calls } = fakeRepo({ id: 'b1' });
    const r = await createTower(repo, { ...tower(toPx(rectangle(20, 30, 0, [100, 100]), 0.1)), floorHeightM: 0 });
    expect(r.ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('swaps a backwards range', async () => {
    const { repo, calls } = fakeRepo({ count: 10 });
    const r = await applyFloorRange(repo, { projectId: 'p1', buildingId: 'b1', from: 12, to: 3, outline: null, height: 5 });
    expect(r.ok).toBe(true);
    expect(calls[0].args[0]).toMatchObject({ from: 3, to: 12, height: 5, clearHeight: false, outline: null, clearOutline: false });
  });

  it('turns "use the base outline" and "use the default height" into clears', async () => {
    const { repo, calls } = fakeRepo({ count: 2 });
    await applyFloorRange(repo, { projectId: 'p1', buildingId: 'b1', from: 3, to: 4, outline: 'base', height: 'default' });
    expect(calls[0].args[0]).toMatchObject({ outline: null, clearOutline: true, height: null, clearHeight: true });
  });

  it('explains a refused image', async () => {
    const { repo } = fakeRepo({ code: 'P0001', message: 'OFFICE:aspect' } satisfies RepoError);
    const r = await replaceSiteImage(repo, { projectId: 'p1', url: 'https://x/a.png', width: 2000, height: 900 });
    expect(r).toEqual({
      ok: false,
      error: 'This image has different proportions from the current site plan, so the outlines cannot follow it. Use an image of the same area.',
    });
  });

  it('explains units in the way', async () => {
    const { repo } = fakeRepo({ code: 'P0001', message: 'OFFICE:has_units' } satisfies RepoError);
    const r = await setFloorCount(repo, { projectId: 'p1', buildingId: 'b1', basements: 0, above: 3 });
    expect(r).toEqual({ ok: false, error: 'Some of those floors have units. Remove the units first.' });
  });

  it('explains why a tower with units cannot become an amenity', () => {
    expect(readable({ code: 'P0001', message: 'OFFICE:amenity_has_units' })).toBe(
      'This tower has units. Delete them before making it an amenity, or they would stay lettable.',
    );
  });

  it('refuses a grid outside 10–5000 m', async () => {
    const { repo, calls } = fakeRepo();
    expect((await setGrid(repo, { projectId: 'p1', widthM: 5, heightM: 100 })).ok).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it('maps a permission error', () => {
    expect(readable({ code: '42501', message: 'permission denied: your role cannot edit this project' }))
      .toBe('Your role cannot edit this project.');
  });
});
