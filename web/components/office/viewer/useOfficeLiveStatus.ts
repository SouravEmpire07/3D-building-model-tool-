'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { applyLiveStatus, isRejoin, parseLiveRow } from '@/lib/office/live-status';
import type { Scene } from '@/lib/office/scene';
import { createBrowserClient } from '@/lib/supabase/client';
import type { OfficeStatus } from '@/types/office';

/**
 * Live office status for one 3D view (Phase 6). Subscribes to office_units UPDATEs
 * of this project (the only table in the realtime publication; RLS decides who
 * receives them) and returns the scene with the latest statuses applied.
 *
 * - One subscription per project for the life of the view (not per scene), so a
 *   staff member's own change, which brings a new server scene, opens no gap.
 * - The override map resets whenever the server sends a new scene, so a fresh
 *   server value wins over an older live one.
 * - After a dropped connection comes back, the view refreshes its server data
 *   (router.refresh) — realtime does not replay missed changes, and the public
 *   pages are rebuilt on every office edit, so that refresh is current.
 * `projectId` null = no subscription.
 */
export function useOfficeLiveStatus(projectId: string | null, scene: Scene): Scene {
  const router = useRouter();
  const sceneRef = useRef(scene);
  useLayoutEffect(() => { sceneRef.current = scene; }, [scene]);
  const [live, setLive] = useState<{ scene: Scene; overrides: Record<string, OfficeStatus> }>({ scene, overrides: {} });
  const overrides = live.scene === scene ? live.overrides : {};

  useEffect(() => {
    if (!projectId) return;
    const supabase = createBrowserClient();
    let joinedBefore = false;
    const channel = supabase
      // A unique topic per subscription: realtime-js returns an existing channel for a reused topic, so a quick
      // stop/start (React's dev double effect, or a remount) would otherwise get the closing channel back.
      .channel(`office-${projectId}-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'office_units', filter: `project_id=eq.${projectId}` },
        (payload) => {
          const row = parseLiveRow(payload.new, projectId);
          if (!row) return;
          setLive((prev) => {
            const current = sceneRef.current;
            const base = prev.scene === current ? prev.overrides : {};
            if (base[row.unitId] === row.status) return prev.scene === current ? prev : { scene: current, overrides: base };
            return { scene: current, overrides: { ...base, [row.unitId]: row.status } };
          });
        },
      )
      .subscribe((status) => {
        if (isRejoin(status, joinedBefore)) router.refresh();
        if (status === 'SUBSCRIBED') joinedBefore = true;
      });
    return () => { channel.unsubscribe(); supabase.removeChannel(channel); };
  }, [projectId, router]);

  return useMemo(() => applyLiveStatus(scene, overrides), [scene, overrides]);
}
