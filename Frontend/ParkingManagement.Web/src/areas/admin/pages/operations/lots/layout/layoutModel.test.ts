import { describe, expect, it } from 'vitest';
import type { FloorLayoutDto } from '@/types/ownerLayout';
import {
  canRemoveEdge, cellAt, commit, detectPrefix, diffSlots, fillRect, fromDto, lineBetween, moveCells, nextSlotCode, openSide, paint,
  redo, renumberSlots, resizeEdge, standardLayout, startHistory, toCells, undo, validateLayout,
  VEHICLE_TYPES, autoDirections, directAlong, rotateAt, type LayoutModel,
  standardSlotCount,
  gridForSlots,
  changeSlotPrefix,
  removeLastSlots,
  isSlot,
  slotCode,
} from './layoutModel';

const slot = (x: number, y: number, code: string, state = 'Available') => ({
  x, y, type: 'slot', code, slotType: 'Standard', maxVehicleType: 'Suv', state, widthCells: 1, heightCells: 1,
});

const dto: FloorLayoutDto = {
  floorId: 8, floorName: 'G', level: 0, versionNo: 1, isPublished: true, publishedAtUtc: null, columns: 3, rows: 2,
  cells: [
    slot(0, 0, 'A-01'),
    slot(1, 0, 'A-02', 'Reserved'),
    { x: 0, y: 1, type: 'entry', widthCells: 1, heightCells: 1 },
    { x: 1, y: 1, type: 'road', widthCells: 1, heightCells: 1 },
    { x: 2, y: 1, type: 'empty', widthCells: 1, heightCells: 1 },
  ],
};
const published = fromDto(dto);

describe('layoutModel', () => {
  it('numbers a new slot with the lowest free code of the existing prefix', () => {
    expect(detectPrefix(published)).toBe('A-');
    expect(nextSlotCode(published, 'A-')).toBe('A-03');
    const withoutFirst = paint(published, 'eraser', 0, 0, 'A-');
    expect(nextSlotCode(withoutFirst, 'a-')).toBe('A-01');
  });

  it('keeps the code when painting over an existing slot with the slot tool', () => {
    expect(paint(published, 'slot', 1, 0, 'B-')).toBe(published);
  });

  it('reports a moved slot instead of a removed and an added one', () => {
    const moved = paint(paint(published, 'eraser', 0, 0, 'A-'), 'slot', 2, 0, 'A-');
    expect(diffSlots(published, moved)).toEqual({ added: [], removed: [], moved: ['A-01'], retyped: [] });
  });

  it('accepts a layout whose slots touch a road', () => {
    expect(validateLayout(paint(paint(published, 'road', 2, 0, 'A-'), 'road', 0, 1, 'A-'), published).errors).toEqual([]);
  });

  it('blocks removing a reserved slot and duplicate codes', () => {
    const removed = paint(published, 'eraser', 1, 0, 'A-');
    expect(validateLayout(removed, published).errors.join()).toContain('A-02');
    const duplicated = { ...published, cells: [...published.cells, slot(2, 0, 'a-01')] };
    expect(validateLayout(duplicated, published).errors.join()).toContain('Duplicate slot codes: A-01');
  });

  it('blocks overlapping and out-of-grid cells, and warns about unreachable slots', () => {
    const wide = { ...published, cells: published.cells.map((c) => (c.code === 'A-01' ? { ...c, widthCells: 2 } : c)) };
    expect(validateLayout(wide, published).errors.join()).toContain('Overlapping');
    expect(validateLayout({ ...published, columns: 1 }, published).errors.join()).toContain('Outside the grid');
    const lonely = { columns: 2, rows: 2, cells: [slot(0, 0, 'Z-01')] };
    expect(validateLayout(lonely, lonely).warnings).toEqual([
      '1 slot(s) do not touch a road: Z-01.',
      'No entry or ramp on this floor.',
    ]);
  });

  it('grows from any side; the top and left sides shift every cell and keep its code', () => {
    const grown = resizeEdge(resizeEdge(published, 'top', 1), 'left', 1);
    expect([grown.columns, grown.rows]).toEqual([4, 3]);
    expect(cellAt(grown, 1, 1)?.code).toBe('A-01');
    expect(diffSlots(published, grown).moved).toEqual(['A-01', 'A-02']);
  });

  it('only removes an empty row or column', () => {
    expect(canRemoveEdge(published, 'right')).toBe(true);
    expect(canRemoveEdge(published, 'top')).toBe(false);
    expect(resizeEdge(published, 'right', -1).columns).toBe(2);
    expect(resizeEdge(published, 'bottom', -1)).toBe(published);
  });

  it('moves a group together and refuses to leave the grid or cover another cell', () => {
    const first = cellAt(published, 0, 0)!;
    const second = cellAt(published, 1, 0)!;
    expect(moveCells(published, [first, second], 1, 0)?.model.cells.filter((c) => c.type === 'slot').map((c) => [c.code, c.x]))
      .toEqual([['A-01', 1], ['A-02', 2]]);
    expect(moveCells(published, [first], 1, 0)).toBeNull();
    expect(moveCells(published, [first], -1, 0)).toBeNull();
    expect(moveCells(published, [first], 0, 1)).toBeNull();
  });

  it('fills a rectangle and paints an unbroken line', () => {
    const filled = fillRect({ columns: 3, rows: 2, cells: [] }, 'slot', { x: 2, y: 1 }, { x: 0, y: 0 }, 'B-');
    expect(filled.cells.map((c) => c.code)).toEqual(['B-01', 'B-02', 'B-03', 'B-04', 'B-05', 'B-06']);
    expect(lineBetween({ x: 0, y: 0 }, { x: 3, y: 0 }).map((p) => p.x)).toEqual([0, 1, 2, 3]);
  });

  it('renumbers in reading order but keeps the code of a reserved slot', () => {
    const messy = {
      columns: 4,
      rows: 1,
      cells: [slot(3, 0, 'A-09'), slot(0, 0, 'A-40'), slot(1, 0, 'A-02', 'Reserved'), slot(2, 0, 'A-17')],
    };
    const result = renumberSlots(messy, published, 'A-');
    expect([0, 1, 2, 3].map((x) => cellAt(result, x, 0)?.code)).toEqual(['A-01', 'A-02', 'A-03', 'A-04']);
  });

  it.each([[5, 5], [12, 8], [20, 11]])('builds a %ix%i standard layout with every slot reachable', (columns, rows) => {
    const layout = standardLayout(columns, rows, 'A-')!;
    expect(validateLayout(layout, layout)).toEqual({ errors: [], warnings: [] });
    expect(layout.cells.some((c) => c.type === 'slot')).toBe(true);
    expect(cellAt(layout, 0, 1)?.type).toBe('entry');
    expect(cellAt(layout, columns - 1, rows - 2)?.type).toBe('exit');
  });

  it('refuses a standard layout on a tiny grid', () => {
    expect(standardLayout(4, 8, 'A-')).toBeNull();
  });

  it('opens a slot towards the neighbouring road', () => {
    expect(openSide(published, cellAt(published, 1, 0)!)).toBe('bottom');
  });

  it('undoes a whole drag stroke as one step', () => {
    const a = paint(published, 'wall', 2, 0, 'A-');
    const b = paint(a, 'wall', 2, 1, 'A-');
    const history = commit(commit(startHistory(published), a, 's1'), b, 's1');
    expect(undo(history).present).toBe(published);
    expect(redo(undo(history)).present).toBe(b);
  });

  it('sends every grid position row by row, with empty cells filled in', () => {
    const cells = toCells(published);
    expect(cells.map((c) => `${c.x},${c.y},${c.type}`)).toEqual([
      '0,0,slot', '1,0,slot', '2,0,empty', '0,1,entry', '1,1,road', '2,1,empty',
    ]);
    expect(cells[0]).toMatchObject({ code: 'A-01', slotType: 'Standard' });
    expect(cells[3]).toMatchObject({ code: null, slotType: null });
  });
});

describe('driving directions and ramps', () => {
  const cell = (x: number, y: number, type: string, extra: object = {}) => ({ x, y, type, widthCells: 1, heightCells: 1, ...extra });
  const roads: LayoutModel = { columns: 4, rows: 3, cells: [cell(0, 0, 'entry'), cell(1, 0, 'road'), cell(2, 0, 'road'), cell(2, 1, 'road'), cell(0, 2, 'wall')] };
  const directions = (m: LayoutModel) => m.cells.map((c) => c.direction ?? '-').join('');

  it('offers only vehicle types the backend accepts', () => {
    expect([...VEHICLE_TYPES]).toEqual(['Motorbike', 'Sedan', 'Suv', 'Pickup', 'Van', 'Oversized']);
  });

  it('turns a road two-way → E → S → W → N → two-way, keeps a ramp directed and ignores walls', () => {
    let model = roads;
    const seen = Array.from({ length: 5 }, () => (model = rotateAt(model, { x: 1, y: 0 })).cells.find((c) => c.x === 1)!.direction ?? '-');
    expect(seen).toEqual(['e', 's', 'w', 'n', '-']);
    const ramp = paint({ columns: 1, rows: 1, cells: [] }, 'ramp', 0, 0, 'A-');
    expect(ramp.cells[0]).toMatchObject({ direction: 'e', rampTo: 'up' });
    expect(rotateAt({ ...ramp, cells: [{ ...ramp.cells[0], direction: 'n' }] }, { x: 0, y: 0 }).cells[0].direction).toBe('e');
    expect(rotateAt(roads, { x: 0, y: 2 })).toBe(roads);
  });

  it('sets directions along a dragged path', () => {
    const dragged = directAlong(roads, [{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 1 }, { x: 3, y: 1 }]);
    // (1,0)→(2,0) đi đông; (2,0)→(2,1) đổi thành nam; (2,1)→(3,1) đi đông, ô (3,1) trống nên bỏ qua.
    expect(directions(dragged)).toBe('-ese-');
  });

  it('points one-way roads away from the entry, going straight where it can', () => {
    expect(directions(autoDirections(roads))).toBe('eess-');
  });

  it('circulates from the entry to the exit without dead ends', () => {
    // Như bãi 9: cổng vào trên phải, cổng ra dưới phải, hai lối ngang nối bằng các lối dọc.
    let lot: LayoutModel = { columns: 8, rows: 4, cells: [] };
    for (let x = 0; x < 7; x += 1) for (const y of [0, 3]) lot = paint(lot, 'road', x, y, 'A-');
    for (const x of [0, 3, 6]) for (const y of [1, 2]) lot = paint(lot, 'road', x, y, 'A-');
    lot = paint(paint(lot, 'entry', 7, 0, 'A-'), 'exit', 7, 3, 'A-');

    const routed = autoDirections(lot);
    const row = (y: number) => Array.from({ length: 7 }, (_, x) => cellAt(routed, x, y)!.direction).join('');

    expect(row(0)).toBe('swwwwww');
    expect(row(3)).toBe('eeeeeee');
    for (const x of [0, 3, 6]) expect([1, 2].map((y) => cellAt(routed, x, y)!.direction)).toEqual(['s', 's']);
    expect(validateLayout(routed, routed).warnings.join(' ')).not.toContain('arrow(s) point into');
    expect(validateLayout(autoDirections(standardLayout(14, 8, 'A-')!), routed).warnings.join(' ')).not.toContain('arrow(s) point into');
  });

  it('warns about arrows into walls and ramps that do not connect two floors', () => {
    const ground: LayoutModel = { columns: 3, rows: 1, cells: [cell(0, 0, 'road', { direction: 'w' }), cell(1, 0, 'ramp', { direction: 'e', rampTo: 'up' })] };
    const upper: LayoutModel = { columns: 3, rows: 1, cells: [cell(2, 0, 'road')] };
    const building = (level: number, floors: Array<[number, number, LayoutModel]>) => ({
      floorId: 1, level, floors: floors.map(([floorId, l, model]) => ({ floorId, floorName: `F${floorId}`, level: l, model })),
    });
    const warnings = (model: LayoutModel, b: ReturnType<typeof building>) => validateLayout(model, model, b).warnings.join(' ');

    expect(warnings(ground, building(0, [[1, 0, ground], [2, 1, upper]]))).toContain('1 arrow(s) point into');
    expect(warnings(ground, building(0, [[1, 0, ground], [2, 1, upper]]))).not.toContain('Ramp at');
    expect(warnings(ground, building(0, [[1, 0, ground]]))).toContain('no floor above');
    expect(warnings(ground, building(0, [[1, 0, ground], [2, 1, { ...upper, cells: [] }]]))).toContain('does not end on a road on F2');
    const down: LayoutModel = { ...ground, cells: [cell(1, 0, 'ramp', { direction: 'w', rampTo: 'down' })] };
    // Ramp xuống đáp ở phía ngược hướng lên dốc (cột 3).
    expect(warnings(down, building(1, [[1, 1, down], [2, 0, upper]]))).not.toContain('Ramp at');
  });

  it('sends direction and ramp target only for drivable cells', () => {
    const cells = toCells({ columns: 3, rows: 1, cells: [cell(0, 0, 'road', { direction: 's' }), cell(1, 0, 'ramp'), cell(2, 0, 'wall', { direction: 'e' })] });
    expect(cells.map((c) => [c.direction, c.rampTo])).toEqual([['s', null], [null, 'up'], [null, null]]);
  });
});

describe('slot-count helpers (Add floor, declared capacity)', () => {
  it('standardSlotCount matches the slots of standardLayout', () => {
    for (const [c, r] of [[5, 5], [12, 6], [12, 8], [17, 11], [30, 20]]) {
      expect(standardSlotCount(c, r)).toBe(standardLayout(c, r, 'S-')!.cells.filter(isSlot).length);
    }
    expect(standardSlotCount(4, 9)).toBe(0);
  });

  it('gridForSlots returns the smallest grid that holds the target', () => {
    const grid = gridForSlots(60)!;
    expect(grid.slots).toBeGreaterThanOrEqual(60);
    expect(standardSlotCount(grid.columns, grid.rows)).toBe(grid.slots);
    expect(grid.columns).toBeGreaterThanOrEqual(grid.rows);
    expect(gridForSlots(0)).toBeNull();
    expect(gridForSlots(100_000)).toBeNull();
  });

  it('changeSlotPrefix keeps the number and leaves other codes alone', () => {
    const model = standardLayout(8, 6, 'S-')!;
    const renamed = changeSlotPrefix(model, 'S-', 'g-');
    expect(renamed.cells.filter(isSlot).every((c) => slotCode(c).startsWith('G-'))).toBe(true);
    expect(slotCode(renamed.cells.filter(isSlot)[0]).slice(2)).toBe(slotCode(model.cells.filter(isSlot)[0]).slice(2));
  });

  it('removeLastSlots drops slots from the bottom-right', () => {
    const model = standardLayout(12, 8, 'S-')!;
    const before = model.cells.filter(isSlot);
    const after = removeLastSlots(model, 5).cells.filter(isSlot);
    expect(after).toHaveLength(before.length - 5);
    const maxY = Math.max(...before.map((c) => c.y));
    expect(before.filter((c) => c.y === maxY).length).toBeGreaterThanOrEqual(5);
    expect(after.filter((c) => c.y === maxY)).toHaveLength(before.filter((c) => c.y === maxY).length - 5);
  });
});
