'use client';

import { useEffect, useMemo, useState } from 'react';
import { applyLiveStatus, parseLiveRow } from '@/lib/office/live-status';
import type { Scene } from '@/lib/office/scene';
import { createBrowserClient } from '@/lib/supabase/client';
import type { OfficeStatus } from '@/types/office';

/**
 * Live office status for one 3D view (Phase 6). Subscribes to office_units UPDATEs
 * of this project (the only table in the realtime publication; RLS decides who
 * receives them) and returns the scene with the latest statuses applied. The
 * override map resets whenever the server sends a new scene, so a fresh server
 * value always wins over an older live one. `projectId` null = no subscription.
 */
export function useOfficeLiveStatus(projectId: string | null, scene: Scene): Scene {
  const [live, setLive] = useState<{ scene: Scene; overrides: Record<string, OfficeStatus> }>({ scene, overrides: {} });
  const overrides = live.scene === scene ? live.overrides : {};

  useEffect(() => {
    if (!projectId) return;
    const supabase = createBrowserClient();
    const channel = supabase
      .channel(`office-${projectId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'office_units', filter: `project_id=eq.${projectId}` },
        (payload) => {
          const row = parseLiveRow(payload.new, projectId);
          if (!row) return;
          setLive((prev) => {
            const base = prev.scene === scene ? prev.overrides : {};
            if (base[row.unitId] === row.status) return prev.scene === scene ? prev : { scene, overrides: base };
            return { scene, overrides: { ...base, [row.unitId]: row.status } };
          });
        },
      )
      .subscribe();
    return () => { channel.unsubscribe(); supabase.removeChannel(channel); };
  }, [projectId, scene]);

  return useMemo(() => applyLiveStatus(scene, overrides), [scene, overrides]);
}
