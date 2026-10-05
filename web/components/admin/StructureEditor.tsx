'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import type { Block, Phase, Project, Unit } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';
import AddBuilding from './structure/AddBuilding';
import BuildingPanel from './structure/BuildingPanel';
import GroupList from './structure/GroupList';
import PhaseAssign from './structure/PhaseAssign';
import { useMutator } from './structure/useMutator';
import './structure/structure.css';

/**
 * The Structure layer — what a project is made of, for both kinds of project.
 *
 * ONE MODEL, TWO SHAPES. project → block? → building? → floor? → unit, with
 * every middle level optional. A plotted project uses none of the middle: its
 * plots hang off the project, so all it needs from this layer is PHASES and a
 * way to put plots into them. An apartment project uses all of it: blocks, then
 * buildings, then floors, then units.
 *
 * PHASES AND BLOCKS ARE DIFFERENT FACTS. A phase is a launch and sales window
 * ("Phase 2"); a block is a physical group of towers ("North Block"). A unit
 * can be in Phase 2, North Block, and neither implies the other. They are two
 * lists here for that reason and must never be collapsed into one.
 *
 * DELETING A PHASE OR A BLOCK DELETES NO INVENTORY. Both foreign keys are
 * ON DELETE SET NULL; the confirmations say so, because a warning that
 * overstates the damage is read once and then ignored forever.
 *
 * WHERE THE DATA COMES FROM. `project`, `buildings` and `units` are server
 * props from the manage page. Phases, blocks and the unit → phase map are NOT
 * (the page's bundle query does not select them yet), so they are read here and
 * re-read after every write to them. Pass `phases` / `blocks` in and they are
 * used as the seed, which removes the first paint's flash.
 *
 * SURFACE. Rendered inside `.pj-page`, whose tokens the `pj-*` classes below
 * read; `structure.css` adds only what that vocabulary has no class for.
 */

type Props = {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  /** Rank >= editor. False makes the whole layer read-only. */
  canEdit?: boolean;
  /** Optional server-rendered seeds. Omitted, they are fetched on mount. */
  phases?: Phase[];
  blocks?: Block[];
};

const sigOf = (rows: { id: string; name: string; display_order: number }[] | undefined) =>
  rows ? rows.map((r) => `${r.id}:${r.name}:${r.display_order}`).join(',') : '';

export default function StructureEditor({
  project, buildings, units, canEdit = false, phases: seedPhases, blocks: seedBlocks,
}: Props) {
  const db = useMemo(() => createBrowserClient(), []);
  const mut = useMutator();

  const [phases, setPhases] = useState<Phase[]>(seedPhases ?? []);
  const [blocks, setBlocks] = useState<Block[]>(seedBlocks ?? []);
  const [unitPhase, setUnitPhase] = useState<Map<string, string | null>>(() => new Map());

  const [openBuilding, setOpenBuilding] = useState<string | null>(buildings[0]?.id ?? null);
  // One confirmation open at a time in the whole layer, so "yes, delete it"
  // always belongs to the thing on screen.
  const [confirmKey, setConfirmKey] = useState<string | null>(null);
  const [phaseDraft, setPhaseDraft] = useState('');
  const [blockDraft, setBlockDraft] = useState('');

  const plotted = project.kind === 'plotted';
  /** Units that hang off the project itself: plots, never flats. */
  const loose = useMemo(() => units.filter((u) => !u.building_id), [units]);
  const noun = plotted ? 'plot' : 'unit';
  const nounPlural = plotted ? 'plots' : 'units';

  const reloadGroups = useCallback(async () => {
    const [p, b] = await Promise.all([
      db.from('phases').select('*').eq('project_id', project.id).order('display_order'),
      db.from('blocks').select('*').eq('project_id', project.id).order('display_order'),
    ]);
    if (p.data) setPhases(p.data as Phase[]);
    if (b.data) setBlocks(b.data as Block[]);
  }, [db, project.id]);

  const reloadUnitPhases = useCallback(async () => {
    const { data } = await db
      .from('units').select('id,phase_id').eq('project_id', project.id).limit(5000);
    if (data) setUnitPhase(new Map(data.map((r) => [r.id, r.phase_id])));
  }, [db, project.id]);

  useEffect(() => { void reloadGroups(); }, [reloadGroups]);

  const hasLoose = loose.length > 0;
  useEffect(() => { if (hasLoose) void reloadUnitPhases(); }, [hasLoose, reloadUnitPhases]);

  // Adopt fresher server seeds if the page ever starts passing them.
  const phaseSeedSig = sigOf(seedPhases);
  const blockSeedSig = sigOf(seedBlocks);
  useEffect(() => {
    if (seedPhases) setPhases(seedPhases);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phaseSeedSig]);
  useEffect(() => {
    if (seedBlocks) setBlocks(seedBlocks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockSeedSig]);

  async function afterGroupWrite() {
    await reloadGroups();
    if (hasLoose) await reloadUnitPhases();
  }

  function inPhase(id: string) {
    const towers = buildings.filter((b) => b.phase_id === id).length;
    const plots = loose.filter((u) => unitPhase.get(u.id) === id).length;
    const bits: string[] = [];
    if (towers) bits.push(`${towers} building${towers === 1 ? '' : 's'}`);
    if (plots) bits.push(`${plots} ${plots === 1 ? noun : nounPlural}`);
    return bits.join(', ');
  }

  function inBlock(id: string) {
    const n = buildings.filter((b) => b.block_id === id).length;
    return n ? `${n} building${n === 1 ? '' : 's'}` : '';
  }

  const footprints = buildings
    .filter((b) => b.footprint)
    .map((b) => ({ id: b.id, name: b.name, kind: b.kind, poly: b.footprint! }));

  return (
    <div className="flex max-w-[760px] flex-col gap-7">
      {mut.error && (
        <p role="status" className="pj-alert-t pj-open max-w-[68ch] text-[12.5px] font-medium">
          {mut.error}
        </p>
      )}

      <GroupList
        title="Phases"
        noun="Phase"
        placeholder="Phase 2"
        table="phases"
        rows={phases}
        projectId={project.id}
        companyId={project.company_id}
        canEdit={canEdit}
        mut={mut}
        onChanged={() => { void afterGroupWrite(); }}
        contents={inPhase}
        loss={(row) => {
          const has = inPhase(row.id);
          return has ? `Its ${has} stay — they lose their phase.` : 'Nothing is in it.';
        }}
        draft={phaseDraft}
        setDraft={setPhaseDraft}
        confirmKey={confirmKey}
        setConfirmKey={setConfirmKey}
      />

      {!plotted && (
        <>
          <div className="border-t border-[color:var(--pj-line)] pt-6">
            <GroupList
              title="Blocks"
              noun="Block"
              placeholder="North Block"
              table="blocks"
              rows={blocks}
              projectId={project.id}
              companyId={project.company_id}
              canEdit={canEdit}
              mut={mut}
              onChanged={() => { void afterGroupWrite(); }}
              contents={inBlock}
              loss={(row) => {
                const has = inBlock(row.id);
                return has ? `Its ${has} stay — they lose their block.` : 'Nothing is in it.';
              }}
              draft={blockDraft}
              setDraft={setBlockDraft}
              confirmKey={confirmKey}
              setConfirmKey={setConfirmKey}
            />
          </div>

          <div className="border-t border-[color:var(--pj-line)] pt-6">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="pj-h3">Buildings</h3>
              {buildings.length > 0 && (
                <span className="pj-num pj-micro">{buildings.length}</span>
              )}
            </div>

            {buildings.length === 0 && !canEdit && <p className="pj-micro mt-2">None.</p>}

            {buildings.length > 0 && (
              <div className="mt-2.5 border-t border-[color:var(--pj-line-soft)]">
                {buildings.map((b) => (
                  <BuildingPanel
                    key={b.id}
                    project={project}
                    building={b}
                    blocks={blocks}
                    phases={phases}
                    units={units.filter((u) => u.building_id === b.id)}
                    others={footprints.filter((f) => f.id !== b.id)}
                    canEdit={canEdit}
                    mut={mut}
                    open={openBuilding === b.id}
                    onToggle={() => setOpenBuilding(openBuilding === b.id ? null : b.id)}
                    confirmKey={confirmKey}
                    setConfirmKey={setConfirmKey}
                  />
                ))}
              </div>
            )}

            {canEdit && (
              <div className="mt-7">
                <p className="mb-3 text-[13px] font-semibold">Add a building</p>
                <AddBuilding
                  project={project}
                  blocks={blocks}
                  phases={phases}
                  existing={footprints}
                  order={buildings.length + 1}
                  mut={mut}
                />
              </div>
            )}
          </div>
        </>
      )}

      {(plotted || hasLoose) && (
        <div className="border-t border-[color:var(--pj-line)] pt-6">
          <PhaseAssign
            units={loose}
            phases={phases}
            assigned={unitPhase}
            canEdit={canEdit}
            mut={mut}
            noun={noun}
            nounPlural={nounPlural}
            onAssigned={(ids, phaseId) => setUnitPhase((prev) => {
              const next = new Map(prev);
              ids.forEach((id) => next.set(id, phaseId));
              return next;
            })}
          />
        </div>
      )}
    </div>
  );
}
