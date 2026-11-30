import type { LayoutMessages } from '@/areas/admin/pages/operations/lots/layout/layoutModel';
import type { Tool } from '@/areas/admin/pages/operations/lots/layout/useLayoutEditing';

export const TOOL_LABELS: Record<Tool, string> = {
  select: 'Chọn',
  slot: 'Ô đỗ',
  road: 'Đường',
  entry: 'Cổng vào',
  exit: 'Cổng ra',
  ramp: 'Dốc',
  pillar: 'Cột',
  wall: 'Tường',
  arrow: 'Chiều chạy',
  eraser: 'Tẩy',
};

export const SLOT_TYPE_LABELS: Record<string, string> = {
  Standard: 'Tiêu chuẩn',
  Oversized: 'Quá khổ',
  EvCharging: 'Sạc điện',
  Disabled: 'Người khuyết tật',
  Motorbike: 'Xe máy',
  Vip: 'VIP',
};

export const VEHICLE_LABELS: Record<string, string> = {
  Motorbike: 'Xe máy',
  Sedan: 'Sedan',
  Suv: 'SUV',
  Pickup: 'Bán tải',
  Van: 'Xe van',
  Oversized: 'Quá khổ',
};

export const COLOR_LABELS: Record<string, string> = {
  Available: 'Trống',
  Occupied: 'Đang đỗ',
  Reserved: 'Đã đặt',
  Maintenance: 'Bảo trì',
  Unavailable: 'Không dùng',
  EvCharging: 'Sạc điện',
  road: 'Đường',
  entry: 'Cổng vào',
  exit: 'Cổng ra',
  ramp: 'Dốc',
  pillar: 'Cột',
  wall: 'Tường',
};

export const DIRECTION_LABELS: Record<string, string> = { n: 'Hướng bắc ↑', e: 'Hướng đông →', s: 'Hướng nam ↓', w: 'Hướng tây ←' };
export const SIDE_LABELS = { top: 'Trên', bottom: 'Dưới', left: 'Trái', right: 'Phải' } as const;

export const VI_LAYOUT_MESSAGES: LayoutMessages = {
  listed: (items) => (items.length > 5 ? `${items.slice(0, 5).join(', ')} và ${items.length - 5} ô khác` : items.join(', ')),
  cellAt: (type, column, row) => `${(COLOR_LABELS[type] ?? type).toLowerCase()} ở cột ${column}, hàng ${row}`,
  outside: (list) => `Nằm ngoài lưới: ${list}.`,
  and: ' và ',
  overlapping: (list) => `Các ô chồng lên nhau: ${list}.`,
  noCode: (n) => `${n} ô đỗ chưa có mã.`,
  duplicates: (list) => `Trùng mã ô đỗ: ${list}.`,
  inUse: (list) => `Không được xóa hoặc đổi mã ô đang đỗ / đã đặt: ${list}.`,
  // Hai mục này đã nằm trong accessErrors (chặn xuất bản) nên để trống, không lặp ở cảnh báo.
  unreachable: () => '',
  noEntry: '',
  deadEnds: (n, list) => `${n} mũi tên chỉ vào tường, ô đỗ hoặc mép lưới: ${list}.`,
  rampNoFloor: (column, row, target) =>
    `Dốc ở cột ${column}, hàng ${row} đi ${target === 'up' ? 'lên nhưng không có tầng trên' : 'xuống nhưng không có tầng dưới'}.`,
  rampNoDirection: (column, row) => `Dốc ở cột ${column}, hàng ${row} chưa chọn hướng lên.`,
  rampNoLanding: (column, row, floors, x, y) =>
    `Dốc ở cột ${column}, hàng ${row} không nối vào đường ở ${floors} (cột ${x}, hàng ${y}).`,
};
