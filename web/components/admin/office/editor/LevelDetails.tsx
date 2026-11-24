'use client';

import { useState } from 'react';
import { safeAction } from '@/lib/office/safe-action';
import {
  saveBlockDetailsAction, saveFloorDetailsAction, saveTowerDetailsAction,
} from '@/server/office/actions/office-editor.actions';
import type { OfficeBlock, OfficeBuilding, OfficeFloor } from '@/types/office';

/**
 * Data entry at building, tower and floor level. The fields are placeholders
 * (decision 26) until the owner's real list arrives as its own migration.
 */

type Common = { projectId: string; canEdit: boolean; onSaved(msg: string): void; onError(msg: string): void };
type Field = { key: string; label: string; kind: 'text' | 'number' | 'list'; initial: string };

const num = (s: string) => (s.trim() === '' ? null : Number(s));
const listOf = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);

function DetailsForm({ title, fields, canEdit, save }: {
  title: string; fields: Field[]; canEdit: boolean; save(v: Record<string, string>): Promise<void>;
}) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [f.key, f.initial])));
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <h4 className="pj-label">{title}</h4>
      {fields.map((f) => (
        <label key={f.key} className="flex flex-col gap-1">
          <span className="pj-micro">{f.label}{f.kind === 'list' ? ' (comma separated)' : ''}</span>
          {f.kind === 'text' ? (
            <textarea className="pj-field" rows={2} disabled={!canEdit} value={v[f.key]}
              onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          ) : (
            <input className="pj-field" inputMode={f.kind === 'number' ? 'decimal' : undefined} disabled={!canEdit}
              value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
          )}
        </label>
      ))}
      {canEdit && (
        <div>
          <button type="button" className="pj-btn pj-btn-sm" disabled={busy}
            onClick={async () => { setBusy(true); await save(v); setBusy(false); }}>
            Save details
          </button>
        </div>
      )}
    </div>
  );
}

function report(c: Common, r: { ok: boolean; error?: string }) {
  if (r.ok) c.onSaved('Details saved.'); else c.onError(r.error ?? 'Could not save the details.');
}

export function BlockDetails({ blockId, row, ...c }: Common & { blockId: string; row: OfficeBlock | undefined }) {
  return (
    <DetailsForm
      key={blockId}
      title="Building details"
      canEdit={c.canEdit}
      fields={[
        { key: 'description', label: 'Description', kind: 'text', initial: row?.description ?? '' },
        { key: 'amenities', label: 'Amenities', kind: 'list', initial: (row?.amenities ?? []).join(', ') },
      ]}
      save={async (v) => report(c, await safeAction(saveBlockDetailsAction({
        projectId: c.projectId, blockId, description: v.description, amenities: listOf(v.amenities),
      })))}
    />
  );
}

export function TowerDetails({ buildingId, row, ...c }: Common & { buildingId: string; row: OfficeBuilding | undefined }) {
  return (
    <DetailsForm
      key={buildingId}
      title="Tower details"
      canEdit={c.canEdit}
      fields={[
        { key: 'description', label: 'Description', kind: 'text', initial: row?.description ?? '' },
        { key: 'area', label: 'Total area (sq ft)', kind: 'number', initial: row?.total_area_sqft?.toString() ?? '' },
        { key: 'year', label: 'Year built', kind: 'number', initial: row?.year_built?.toString() ?? '' },
        { key: 'amenities', label: 'Amenities', kind: 'list', initial: (row?.amenities ?? []).join(', ') },
      ]}
      save={async (v) => report(c, await safeAction(saveTowerDetailsAction({
        projectId: c.projectId, buildingId, description: v.description, totalAreaSqft: num(v.area),
        yearBuilt: num(v.year), amenities: listOf(v.amenities),
      })))}
    />
  );
}

export function FloorDetails({ floorId, row, ...c }: Common & { floorId: string; row: OfficeFloor | undefined }) {
  return (
    <DetailsForm
      key={floorId}
      title="Floor details"
      canEdit={c.canEdit}
      fields={[
        { key: 'description', label: 'Description', kind: 'text', initial: row?.description ?? '' },
        { key: 'area', label: 'Lettable area (sq ft)', kind: 'number', initial: row?.lettable_area_sqft?.toString() ?? '' },
      ]}
      save={async (v) => report(c, await safeAction(saveFloorDetailsAction({
        projectId: c.projectId, floorId, description: v.description, lettableAreaSqft: num(v.area),
      })))}
    />
  );
}
