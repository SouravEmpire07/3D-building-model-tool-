import { describe, expect, it } from 'vitest';
import { MAP_FOV, prepareParallelMap, type ParallelMapLike } from './parallel-map';

type Hook = (z: number, d2: number, dz: number, d3: number, fov: number) => number;

/** A stand-in for maplibregl.Map that records what prepareParallelMap does to it. */
function fakeMap(layers: string[], sources: string[]) {
  const present = new Set(layers);
  const src: Record<string, { calculateTileZoom?: Hook }> = Object.fromEntries(sources.map((s) => [s, {}]));
  const zoomRange: Record<string, [number, number]> = {};
  const state = { fov: null as number | null };
  const added: { sources: Record<string, unknown>; layers: unknown[] } = { sources: {}, layers: [] };
  const map: ParallelMapLike = {
    addSource: (id, spec) => { added.sources[id] = spec; },
    addLayer: (spec) => { added.layers.push(spec); },
    getLayer: (id) => (present.has(id) ? { id } : undefined),
    removeLayer: (id) => present.delete(id),
    setLayerZoomRange: (id, lo, hi) => { zoomRange[id] = [lo, hi]; },
    getStyle: () => ({ sources: Object.fromEntries(sources.map((s) => [s, {}])) }),
    getSource: (id) => src[id],
    setVerticalFieldOfView: (f) => { state.fov = f; },
  };
  return { map, present, src, zoomRange, state, added };
}

describe('prepareParallelMap', () => {
  it('drops the 3D buildings, keeps flat ones at every zoom, loads tiles at the centre zoom and narrows the lens', () => {
    const f = fakeMap(['background', 'building', 'building-3d', 'road'], ['openmaptiles', 'ne2_shaded']);
    prepareParallelMap(f.map);
    expect(f.present.has('building-3d')).toBe(false);
    expect(f.present.has('building')).toBe(true);
    expect(f.zoomRange.building).toEqual([13, 24]);
    for (const id of ['openmaptiles', 'ne2_shaded']) {
      const hook = f.src[id].calculateTileZoom;
      expect(typeof hook).toBe('function');
      expect(hook!(15.3, 1, 2, 3, 0.1)).toBe(15.3);
    }
    expect(MAP_FOV).toBe(0.1);
    expect(f.state.fov).toBe(0.1);
  });

  it('adds no park mask unless asked', () => {
    const f = fakeMap(['building'], ['openmaptiles']);
    prepareParallelMap(f.map);
    expect(f.added.layers).toEqual([]);
    expect(f.added.sources).toEqual({});
  });

  it('masks the park on top of every map layer, in the lawn colour, as a closed polygon', () => {
    const f = fakeMap(['building', 'label'], ['openmaptiles']);
    prepareParallelMap(f.map, { ring: [[77.61, 13.04], [77.62, 13.04], [77.62, 13.05]], color: '#e1e7d4' });
    expect(f.added.sources['office-park']).toEqual({
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[77.61, 13.04], [77.62, 13.04], [77.62, 13.05], [77.61, 13.04]]] } },
    });
    expect(f.added.layers).toEqual([{
      id: 'office-park-mask', type: 'fill', source: 'office-park', paint: { 'fill-color': '#e1e7d4', 'fill-opacity': 1 },
    }]);
  });

  it('skips a park outline with fewer than three corners', () => {
    const f = fakeMap([], ['openmaptiles']);
    prepareParallelMap(f.map, { ring: [[1, 2], [3, 4]], color: '#fff' });
    expect(f.added.layers).toEqual([]);
  });

  it('copes with a style that has neither building layer', () => {
    const f = fakeMap(['background', 'road'], ['openmaptiles']);
    expect(() => prepareParallelMap(f.map)).not.toThrow();
    expect(f.zoomRange).toEqual({});
    expect(f.src.openmaptiles.calculateTileZoom!(12, 0, 0, 0, 0.1)).toBe(12);
    expect(f.state.fov).toBe(0.1);
  });
});
