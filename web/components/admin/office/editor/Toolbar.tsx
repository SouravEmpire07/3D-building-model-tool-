'use client';

import type { Tool } from '@/lib/office/editor-state';

/** The pad's tools. Hidden entirely for viewers (read-only workspace). */
const TOOLS: { tool: Tool; label: string; title: string }[] = [
  { tool: 'select', label: 'Select', title: 'Click a tower; drag corners; click an edge to add a corner; Delete removes the chosen corner' },
  { tool: 'rectangle', label: 'Rectangle', title: 'Click the pad to place a rectangle of the size in the panel' },
  { tool: 'lshape', label: 'L-shape', title: 'Click the pad to place an L of the size in the panel' },
  { tool: 'trace', label: 'Trace', title: 'Click corners; click the first corner or press Enter to close; Backspace undoes; Escape cancels' },
  { tool: 'moveAll', label: 'Move all', title: 'Drag to move every outline together' },
  { tool: 'scale', label: 'Scale', title: 'Click two points a known distance apart' },
];

export default function Toolbar({
  tool, enabled, onTool,
}: {
  tool: Tool;
  /** Tools that make sense right now (others are disabled). */
  enabled: Set<Tool>;
  onTool(t: Tool): void;
}) {
  return (
    <div className="oe-tools" role="toolbar" aria-label="Drawing tools">
      {TOOLS.map((t) => (
        <button
          key={t.tool}
          type="button"
          className="pj-btn pj-btn-sm oe-tool"
          aria-pressed={tool === t.tool}
          disabled={!enabled.has(t.tool)}
          title={t.title}
          onClick={() => onTool(t.tool)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
