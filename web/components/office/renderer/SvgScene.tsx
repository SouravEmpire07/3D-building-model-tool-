'use client';

import { useEffect, useRef } from 'react';
import { siteBox, type GroundBox, type Viewport } from '@/lib/office/projection';
import { SvgRenderer } from './svg-renderer';
import type { RenderInput } from './types';
import type { CameraController } from './use-camera';

/**
 * Owns the <svg>, the renderer instance and the input bindings. It redraws on
 * every camera frame and whenever the non-camera input changes; React never
 * re-renders per frame.
 */
export default function SvgScene({
  input, camera, onTap, onResize, getBox,
}: {
  input: Omit<RenderInput, 'camera' | 'planMix'>;
  camera: CameraController;
  onTap: (x: number, y: number) => void;
  onResize: (vp: Viewport) => void;
  /** Where user moves may take the camera; defaults to the site. View in Map lets it roam past the park. */
  getBox?: () => GroundBox | null;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const renderer = useRef<SvgRenderer | null>(null);
  const latest = useRef({ input, onTap, onResize, getBox });
  latest.current = { input, onTap, onResize, getBox };

  useEffect(() => {
    const stage = stageRef.current;
    const svg = svgRef.current;
    if (!stage || !svg) return;
    const r = new SvgRenderer(svg);
    renderer.current = r;

    const draw = () => r.render({ ...latest.current.input, camera: camera.cam.current, planMix: camera.mix.current });
    const ro = new ResizeObserver(([entry]) => {
      const vp = { w: entry.contentRect.width, h: entry.contentRect.height };
      r.resize(vp);
      latest.current.onResize(vp);
      draw();
    });
    ro.observe(stage);
    const unsub = camera.subscribe(draw);
    const unbind = camera.bind(
      stage,
      (x, y) => latest.current.onTap(x, y),
      () => (latest.current.getBox ? latest.current.getBox() : siteBox(latest.current.input.scene.site)),
    );
    return () => {
      ro.disconnect();
      unsub();
      unbind();
      renderer.current = null;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
    };
  }, [camera]);

  useEffect(() => {
    renderer.current?.render({ ...input, camera: camera.cam.current, planMix: camera.mix.current });
  }, [input, camera]);

  return (
    <div ref={stageRef} className="ov-stage">
      <svg ref={svgRef} className="ov-svg" aria-label="Office compound model" role="img" />
    </div>
  );
}
