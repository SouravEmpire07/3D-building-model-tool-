import type { Pt } from './geometry';

/**
 * The editor's drawing tools as a small state machine (pure, tested). The pad
 * turns pointer and key input into events; `reduce` decides what they mean.
 *
 * - trace: clicks add corners; a click near the first corner (with 3+ corners)
 *   or Enter closes the outline; Backspace drops the last corner; Escape cancels.
 * - scale: two clicks mark a known distance; a third click starts again.
 * - select / rectangle / lshape / moveAll: clicks are handled by the workspace
 *   (selection, placing a preset, dragging everything); the state only records
 *   the tool.
 */

export type Tool = 'select' | 'rectangle' | 'lshape' | 'trace' | 'moveAll' | 'scale';

export type EditorState = { tool: Tool; draft: Pt[]; scalePoints: Pt[]; closed: boolean };

export type EditorEvent =
  | { type: 'tool'; tool: Tool }
  | { type: 'click'; at: Pt; nearFirst: boolean }
  | { type: 'enter' }
  | { type: 'backspace' }
  | { type: 'escape' }
  /** The tools allowed right now changed (tab, mode): a tool not among them falls back to select. */
  | { type: 'restrict'; allowed: Tool[] };

export function initialEditor(): EditorState {
  return { tool: 'select', draft: [], scalePoints: [], closed: false };
}

export function reduce(s: EditorState, e: EditorEvent): EditorState {
  switch (e.type) {
    case 'tool':
      return { ...initialEditor(), tool: e.tool };
    case 'escape':
      return initialEditor();
    case 'restrict':
      return e.allowed.includes(s.tool) ? s : initialEditor();
    case 'click':
      if (s.tool === 'trace') {
        if (s.closed) return { ...s, draft: [e.at], closed: false };
        if (e.nearFirst && s.draft.length >= 3) return { ...s, closed: true };
        if (e.nearFirst && s.draft.length > 0) return s;
        return { ...s, draft: [...s.draft, e.at] };
      }
      if (s.tool === 'scale') {
        return { ...s, scalePoints: s.scalePoints.length >= 2 ? [e.at] : [...s.scalePoints, e.at] };
      }
      return s;
    case 'enter':
      return s.tool === 'trace' && s.draft.length >= 3 ? { ...s, closed: true } : s;
    case 'backspace':
      if (s.tool === 'trace' && !s.closed) return { ...s, draft: s.draft.slice(0, -1) };
      if (s.tool === 'scale') return { ...s, scalePoints: s.scalePoints.slice(0, -1) };
      return s;
  }
}

/** The traced outline once it has been closed, else null. */
export function closedOutline(s: EditorState): Pt[] | null {
  return s.tool === 'trace' && s.closed ? s.draft : null;
}
