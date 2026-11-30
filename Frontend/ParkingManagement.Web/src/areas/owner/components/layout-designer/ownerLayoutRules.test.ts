import { describe, expect, it } from 'vitest';
import { isSlot, paint, validateLayout, type LayoutModel } from '@/areas/admin/pages/operations/lots/layout/layoutModel';
import { accessErrors, blockedSlots, layoutForSlots } from './ownerLayoutRules';

const empty = (columns: number, rows: number): LayoutModel => ({ columns, rows, cells: [] });
const draw = (cells: [Parameters<typeof paint>[1], number, number][]) =>
  cells.reduce((m, [tool, x, y]) => paint(m, tool, x, y, 'A'), empty(8, 4));

describe('layoutForSlots', () => {
  it.each([1, 7, 20, 60, 200])('draws exactly %i slots, none blocked and nothing the server would reject', (target) => {
    const model = layoutForSlots(target, 'S')!;
    expect(model.cells.filter(isSlot)).toHaveLength(target);
    expect(accessErrors(model)).toEqual([]);
    expect(validateLayout(model, empty(model.columns, model.rows)).errors).toEqual([]);
  });
  it('gives up beyond the largest grid', () => {
    expect(layoutForSlots(100000, 'S')).toBeNull();
  });
});

describe('accessErrors', () => {
  const line = draw([
    ['entry', 0, 1],
    ['road', 1, 1],
    ['road', 2, 1],
    ['exit', 3, 1],
    ['slot', 1, 0],
  ]);
  it('accepts a slot on a road that links the entry to the exit', () => {
    expect(accessErrors(line)).toEqual([]);
  });
  it('flags a slot on a road cut off from the gates, and a slot with no road', () => {
    const cut = [
      ['road', 6, 1],
      ['slot', 6, 0],
      ['slot', 5, 3],
    ].reduce((m, [tool, x, y]) => paint(m, tool as 'road' | 'slot', x as number, y as number, 'A'), line);
    expect(blockedSlots(cut)).toHaveLength(2);
    expect(accessErrors(cut)[0]).toContain('2 ô đỗ bị chặn');
  });
  it('needs an entry, an exit and at least one slot; a ramp counts as both gates', () => {
    expect(accessErrors(empty(4, 4))).toEqual(['Tầng chưa có ô đỗ nào.']);
    expect(accessErrors(draw([['slot', 1, 0]]))).toEqual(['Tầng chưa có cổng vào.', 'Tầng chưa có cổng ra.']);
    expect(accessErrors(draw([['ramp', 0, 1], ['road', 1, 1], ['slot', 1, 0]]))).toEqual([]);
  });
});
