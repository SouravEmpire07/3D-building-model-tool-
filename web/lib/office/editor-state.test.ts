import { describe, expect, it } from 'vitest';
import { closedOutline, initialEditor, reduce, type EditorEvent, type EditorState } from './editor-state';

const run = (events: EditorEvent[], s: EditorState = initialEditor()) => events.reduce(reduce, s);
const click = (x: number, y: number, nearFirst = false): EditorEvent => ({ type: 'click', at: [x, y], nearFirst });

describe('editor tool state', () => {
  it('starts in select with nothing drafted', () => {
    expect(initialEditor()).toEqual({ tool: 'select', draft: [], scalePoints: [], closed: false });
  });

  it('closes a trace on a click near the first point after three corners', () => {
    const s = run([{ type: 'tool', tool: 'trace' }, click(0, 0), click(10, 0), click(10, 10), click(0, 0.2, true)]);
    expect(closedOutline(s)).toEqual([[0, 0], [10, 0], [10, 10]]);
  });

  it('does not close a trace with only two corners', () => {
    const s = run([{ type: 'tool', tool: 'trace' }, click(0, 0), click(10, 0), click(0, 0, true)]);
    expect(closedOutline(s)).toBeNull();
    expect(s.draft).toHaveLength(2);
  });

  it('closes a trace with Enter', () => {
    const s = run([{ type: 'tool', tool: 'trace' }, click(0, 0), click(10, 0), click(10, 10), { type: 'enter' }]);
    expect(closedOutline(s)).toHaveLength(3);
  });

  it('drops the last point on Backspace', () => {
    const s = run([{ type: 'tool', tool: 'trace' }, click(0, 0), click(10, 0), { type: 'backspace' }]);
    expect(s.draft).toEqual([[0, 0]]);
  });

  it('cancels on Escape and goes back to select', () => {
    const s = run([{ type: 'tool', tool: 'trace' }, click(0, 0), click(10, 0), { type: 'escape' }]);
    expect(s).toEqual(initialEditor());
  });

  it('takes two scale points and restarts on a third click', () => {
    const two = run([{ type: 'tool', tool: 'scale' }, click(0, 0), click(30, 40)]);
    expect(two.scalePoints).toEqual([[0, 0], [30, 40]]);
    expect(run([click(5, 5)], two).scalePoints).toEqual([[5, 5]]);
  });

  it('clears drafts when the tool changes', () => {
    const s = run([{ type: 'tool', tool: 'trace' }, click(0, 0), { type: 'tool', tool: 'scale' }]);
    expect(s.draft).toEqual([]);
    expect(s.tool).toBe('scale');
  });
});
