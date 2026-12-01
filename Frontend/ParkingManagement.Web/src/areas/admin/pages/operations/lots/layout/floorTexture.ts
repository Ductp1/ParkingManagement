import { tr } from '@/i18n';
import type { LayoutCellDto } from '@/types/ownerLayout';
import {
  DIRECTION_STEP,
  DRIVABLE,
  LAYOUT_COLORS,
  colorKeyOf,
  directionOf,
  isSlot,
  openSide,
  slotCode,
  type Direction,
  type LayoutModel,
  type Side,
} from './layoutModel';

/** Mặt sàn vẽ bằng canvas: nhựa đường, vạch ô đỗ, mã ô, vạch lối đi, mũi tên chiều chạy, cổng. */
const MAX_TEXTURE = 4096;
const MAX_CELL_PIXELS = 128;

const PAINT = '#f1f5f9';
const LANE_PAINT = '#fbbf24';

const key = (x: number, y: number) => `${x},${y}`;

const TINT: Partial<Record<string, string>> = {
  Occupied: 'rgba(220,38,38,0.30)',
  Reserved: 'rgba(245,158,11,0.45)',
  Maintenance: 'rgba(100,116,139,0.45)',
  Unavailable: 'rgba(148,163,184,0.45)',
  EvCharging: 'rgba(8,145,178,0.45)',
};

/** Hạt nhựa đường: vị trí cố định theo chỉ số nên mỗi lần dựng lại trông như nhau. */
const grain = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
  const count = Math.min(12000, Math.round((width * height) / 220));
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect((i * 7919) % width, (i * 104729 + (i % 17) * 31) % height, 2, 2);
  }
};

const slotPaint = (ctx: CanvasRenderingContext2D, c: LayoutCellDto, side: Side, px: number, showState: boolean) => {
  const x = c.x * px;
  const y = c.y * px;
  const w = c.widthCells * px;
  const h = c.heightCells * px;
  const colour = colorKeyOf(c, showState);
  const tint = TINT[colour] ?? (c.slotType === 'Disabled' ? 'rgba(37,99,235,0.5)' : null);
  if (tint) {
    ctx.fillStyle = tint;
    ctx.fillRect(x, y, w, h);
  }
  if (colour === 'Maintenance') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.strokeStyle = 'rgba(250,204,21,0.8)';
    ctx.lineWidth = px * 0.08;
    for (let o = -h; o < w; o += px * 0.28) {
      ctx.beginPath();
      ctx.moveTo(x + o, y + h);
      ctx.lineTo(x + o + h, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Vạch trắng ba cạnh, để hở cạnh quay ra lối đi.
  const t = Math.max(2, px * 0.045);
  ctx.fillStyle = PAINT;
  if (side !== 'top') ctx.fillRect(x, y, w, t);
  if (side !== 'bottom') ctx.fillRect(x, y + h - t, w, t);
  if (side !== 'left') ctx.fillRect(x, y, t, h);
  if (side !== 'right') ctx.fillRect(x + w - t, y, t, h);

  // Mã ô sơn gần đầu ô phía lối đi để không bị xe che.
  const inset = px * 0.16;
  const at = {
    bottom: [x + w / 2, y + h - inset],
    top: [x + w / 2, y + inset],
    left: [x + inset, y + h / 2],
    right: [x + w - inset, y + h / 2],
  }[side];
  ctx.save();
  ctx.translate(at[0], at[1]);
  if (side === 'left') ctx.rotate(Math.PI / 2);
  if (side === 'right') ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = PAINT;
  ctx.font = `bold ${Math.round(px * 0.2)}px sans-serif`;
  ctx.fillText(slotCode(c), 0, 0, px * 0.9);
  ctx.restore();

  if (c.slotType === 'Disabled' || c.slotType === 'EvCharging') {
    ctx.fillStyle = PAINT;
    ctx.font = `${Math.round(px * 0.36)}px sans-serif`;
    ctx.fillText(c.slotType === 'Disabled' ? '♿' : '⚡', x + w / 2, y + h / 2);
  }
};

const ARROW_ANGLE: Record<Direction, number> = { e: 0, s: Math.PI / 2, w: Math.PI, n: -Math.PI / 2 };

const arrow = (ctx: CanvasRenderingContext2D, px: number) => {
  ctx.fillStyle = PAINT;
  ctx.beginPath();
  ctx.moveTo(px * 0.28, 0);
  ctx.lineTo(px * 0.04, -px * 0.17);
  ctx.lineTo(px * 0.04, -px * 0.06);
  ctx.lineTo(-px * 0.28, -px * 0.06);
  ctx.lineTo(-px * 0.28, px * 0.06);
  ctx.lineTo(px * 0.04, px * 0.06);
  ctx.lineTo(px * 0.04, px * 0.17);
  ctx.closePath();
  ctx.fill();
};

const dash = (ctx: CanvasRenderingContext2D, px: number) => {
  ctx.fillStyle = LANE_PAINT;
  ctx.fillRect(-px * 0.25, -px * 0.025, px * 0.5, px * 0.05);
};

/** Đường một chiều: mũi tên ở ô đầu đoạn rồi cách một ô; đường hai chiều: vạch giữa trên đoạn thẳng. */
const lanePaint = (ctx: CanvasRenderingContext2D, model: LayoutModel, px: number) => {
  const drivable = new Set(
    model.cells.filter((c) => DRIVABLE.has(c.type)).map((c) => key(c.x, c.y))
  );
  const roads = model.cells.filter((cell) => cell.type === 'road');
  const directions = new Map(roads.map((c) => [key(c.x, c.y), directionOf(c)]));
  for (const c of roads) {
    const direction = directionOf(c);
    const [left, right, up, down] = [
      drivable.has(key(c.x - 1, c.y)),
      drivable.has(key(c.x + 1, c.y)),
      drivable.has(key(c.x, c.y - 1)),
      drivable.has(key(c.x, c.y + 1)),
    ];
    const horizontal = (left || right) && !up && !down;
    const vertical = (up || down) && !left && !right;
    if (!direction && !horizontal && !vertical) continue;

    ctx.save();
    ctx.translate((c.x + 0.5) * px, (c.y + 0.5) * px);
    if (direction) {
      const [dx, dy] = DIRECTION_STEP[direction];
      let behind = 0;
      while (directions.get(key(c.x - dx * (behind + 1), c.y - dy * (behind + 1))) === direction) behind += 1;
      ctx.rotate(ARROW_ANGLE[direction]);
      if (behind % 2 === 0) arrow(ctx, px);
      else dash(ctx, px);
    } else {
      if (vertical) ctx.rotate(Math.PI / 2);
      dash(ctx, px);
    }
    ctx.restore();
  }
};

/** null khi trình duyệt không vẽ được canvas 2D. */
export const paintFloor = (model: LayoutModel, showState: boolean, openings: LayoutCellDto[] = []): HTMLCanvasElement | null => {
  const px = Math.min(MAX_CELL_PIXELS, Math.floor(MAX_TEXTURE / Math.max(model.columns, model.rows)));
  const canvas = document.createElement('canvas');
  canvas.width = model.columns * px;
  canvas.height = model.rows * px;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#454b55';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const c of model.cells) {
    if (DRIVABLE.has(c.type)) {
      ctx.fillStyle = '#535a66';
      ctx.fillRect(c.x * px, c.y * px, c.widthCells * px, c.heightCells * px);
    }
  }
  grain(ctx, canvas.width, canvas.height);
  lanePaint(ctx, model, px);
  for (const c of model.cells) {
    if (isSlot(c)) slotPaint(ctx, c, openSide(model, c), px, showState);
    else if (c.type === 'entry' || c.type === 'exit') {
      ctx.fillStyle = LAYOUT_COLORS[c.type];
      ctx.fillRect(c.x * px + px * 0.08, c.y * px + px * 0.08, c.widthCells * px - px * 0.16, c.heightCells * px - px * 0.16);
      ctx.fillStyle = PAINT;
      ctx.font = `bold ${Math.round(px * 0.34)}px sans-serif`;
      ctx.fillText(c.type === 'entry' ? tr('IN') : tr('OUT'), (c.x + c.widthCells / 2) * px, (c.y + c.heightCells / 2) * px);
    }
  }
  // Lỗ thông tầng chỗ ramp xuyên qua sàn (vật liệu dùng alphaTest nên phần trong suốt không vẽ).
  for (const c of openings) ctx.clearRect(c.x * px, c.y * px, c.widthCells * px, c.heightCells * px);
  return canvas;
};
