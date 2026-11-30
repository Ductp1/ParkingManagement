import {
  DRIVABLE,
  gridForSlots,
  isSlot,
  removeLastSlots,
  slotCode,
  standardLayout,
  type LayoutModel,
} from '@/areas/admin/pages/operations/lots/layout/layoutModel';
import type { LayoutCellDto } from '@/types/ownerLayout';

const NEIGHBOURS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

const cellsOf = (c: LayoutCellDto) =>
  Array.from({ length: c.widthCells }, (_, dx) => Array.from({ length: c.heightCells }, (_, dy) => [c.x + dx, c.y + dy] as const)).flat();

/**
 * Ô đỗ bị chặn = không giáp đoạn đường nào thông được cả cổng vào lẫn cổng ra (ramp tính là cả hai, vì nối sang tầng khác).
 * shortcut: coi đường là hai chiều; mũi tên một chiều do cảnh báo "mũi tên chỉ vào tường" của validateLayout nhắc.
 */
export const blockedSlots = (model: LayoutModel): LayoutCellDto[] => {
  const road = new Map<string, string>();
  for (const c of model.cells) if (DRIVABLE.has(c.type)) for (const [x, y] of cellsOf(c)) road.set(`${x},${y}`, c.type);

  const open = new Set<string>();
  const seen = new Set<string>();
  for (const start of road.keys()) {
    if (seen.has(start)) continue;
    const group = [start];
    seen.add(start);
    for (let i = 0; i < group.length; i += 1) {
      const [x, y] = group[i].split(',').map(Number);
      for (const [dx, dy] of NEIGHBOURS) {
        const next = `${x + dx},${y + dy}`;
        if (road.has(next) && !seen.has(next)) {
          seen.add(next);
          group.push(next);
        }
      }
    }
    const types = new Set(group.map((key) => road.get(key)));
    if ((types.has('entry') || types.has('ramp')) && (types.has('exit') || types.has('ramp'))) group.forEach((key) => open.add(key));
  }

  return model.cells.filter(
    (c) => isSlot(c) && !cellsOf(c).some(([x, y]) => NEIGHBOURS.some(([dx, dy]) => open.has(`${x + dx},${y + dy}`)))
  );
};

/** Lỗi chặn xuất bản ở phía chủ bãi: tầng phải có lối vào, lối ra và mọi ô đỗ đi được. */
export const accessErrors = (model: LayoutModel): string[] => {
  if (!model.cells.some(isSlot)) return ['Tầng chưa có ô đỗ nào.'];
  const has = (type: string) => model.cells.some((c) => c.type === type || c.type === 'ramp');
  const errors: string[] = [];
  if (!has('entry')) errors.push('Tầng chưa có cổng vào.');
  if (!has('exit')) errors.push('Tầng chưa có cổng ra.');
  const blocked = errors.length ? [] : blockedSlots(model);
  if (blocked.length) {
    const names = blocked.slice(0, 5).map((c) => slotCode(c) || `cột ${c.x + 1} hàng ${c.y + 1}`);
    errors.push(
      `${blocked.length} ô đỗ bị chặn (không có đường nối từ cổng vào tới cổng ra): ${names.join(', ')}${blocked.length > 5 ? '…' : ''}.`
    );
  }
  return errors;
};

/** Sơ đồ chuẩn đúng số ô cần: tường, cổng vào / ra, đường đi và đúng `target` ô đỗ. Null khi vượt lưới tối đa. */
export const layoutForSlots = (target: number, prefix: string): LayoutModel | null => {
  const grid = gridForSlots(target);
  if (!grid) return null;
  const model = standardLayout(grid.columns, grid.rows, prefix);
  return model && removeLastSlots(model, grid.slots - target);
};
