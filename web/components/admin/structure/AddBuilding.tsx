'use client';

import { useMemo, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import { BUILDING_KINDS, BUILDING_KIND_LABEL } from '@/types/db';
import type { Block, BuildingKind, Phase, Polygon, Project } from '@/types/db';
import FootprintPad from './FootprintPad';
import type { Mutator } from './useMutator';

/**
 * A new building: what it is called, what it is, where it stands.
 *
 * The footprint plus the floor height is the ENTIRE input to the generated
 * massing on the map — nobody uploads a render — so the pad is part of adding
 * one rather than a later chore. It can still be redrawn from the building
 * itself afterwards.
 */
export default function AddBuilding({
  project, blocks, phases, existing, order, mut,
}: {
  project: Project;
  blocks: Block[];
  phases: Phase[];
  existing: { name: string; kind: BuildingKind; poly: Polygon }[];
  /** display_order for the next one. */
  order: number;
  mut: Mutator;
}) {
  const db = useMemo(() => createBrowserClient(), []);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<BuildingKind>('tower');
  const [height, setHeight] = useState('3.2');
  const [blockId, setBlockId] = useState('');
  const [phaseId, setPhaseId] = useState('');
  const [footprint, setFootprint] = useState<Polygon | null>(null);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) { mut.setError('Give the building a name.'); return; }

    const ok = await mut.run('add-building', async () =>
      db.from('buildings').insert({
        project_id: project.id,
        company_id: project.company_id,
        name: clean,
        kind,
        floor_height_m: Number(height) || 3.2,
        block_id: blockId || null,
        phase_id: phaseId || null,
        footprint,
        is_sellable: kind === 'tower' || kind === 'villa',
        display_order: order,
      }));

    if (ok) { setName(''); setFootprint(null); }
  }

  return (
    <form onSubmit={add} className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
      <div className="flex flex-col gap-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Name</span>
            <input className="pj-field" value={name} placeholder="A"
                   onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Kind</span>
            <select className="pj-field" value={kind}
                    onChange={(e) => setKind(e.target.value as BuildingKind)}>
              {BUILDING_KINDS.map((k) => (
                <option key={k} value={k}>{BUILDING_KIND_LABEL[k]}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Block</span>
            <select className="pj-field" value={blockId}
                    onChange={(e) => setBlockId(e.target.value)}>
              <option value="">—</option>
              {blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Phase</span>
            <select className="pj-field" value={phaseId}
                    onChange={(e) => setPhaseId(e.target.value)}>
              <option value="">—</option>
              {phases.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="pj-label">Floor height (m)</span>
            <input className="pj-field pj-num" inputMode="decimal" value={height}
                   onChange={(e) => setHeight(e.target.value)} />
          </label>
        </div>

        <button
          type="submit"
          className={`pj-btn self-start ${mut.busy('add-building') ? 'pj-busy' : ''}`}
          disabled={mut.busy('add-building')}
        >
          {mut.busy('add-building') ? 'Adding' : 'Add building'}
        </button>
      </div>

      <FootprintPad
        planUrl={project.site_plan_image_url}
        width={project.site_plan_width}
        height={project.site_plan_height}
        existing={existing}
        value={footprint}
        onChange={setFootprint}
        idle={existing.length ? 'Grey shapes are already placed.' : 'Drag a rectangle over its plot.'}
      />
    </form>
  );
}
