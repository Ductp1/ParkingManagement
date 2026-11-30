import { useState, type FormEvent } from 'react';
import { ownerStructureApi } from '@/api/ownerStructureApi';
import { MAX_GRID, gridForSlots, standardSlotCount } from '@/areas/admin/pages/operations/lots/layout/layoutModel';
import type { ParkingLotHierarchyDto } from '@/types/ownerStructure';
import { Alert, Select } from './ui';
import { buttonClass, cardClass, inputClass, labelClass } from './styles';

const NEW_ZONE = 'new';

/** Thêm tầng (và khu vực nếu chưa có) ngay trên trang thiết kế, lưới gợi ý theo số chỗ dự kiến. */
export function AddFloorForm({
  lot,
  onDone,
  onCancel,
}: {
  lot: ParkingLotHierarchyDto;
  onDone: (floorId: number) => void;
  onCancel?: () => void;
}) {
  const floorCount = lot.zones.reduce((n, z) => n + z.floors.length, 0);
  const existing = lot.zones.reduce((n, z) => n + z.floors.reduce((m, f) => m + f.slots.length, 0), 0);
  const suggested = Math.max(lot.totalSlots - existing, 0) || 20;
  const [zoneId, setZoneId] = useState(lot.zones[0] ? String(lot.zones[0].id) : NEW_ZONE);
  const [zoneCode, setZoneCode] = useState(lot.zones.length ? '' : 'A');
  const [zoneName, setZoneName] = useState(lot.zones.length ? '' : 'Khu A');
  const [name, setName] = useState(floorCount ? '' : 'Tầng trệt');
  const [level, setLevel] = useState('0');
  const [slots, setSlots] = useState(String(suggested));
  const [grid, setGrid] = useState(() => gridForSlots(suggested) ?? { columns: 12, rows: 8 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const changeSlots = (value: string) => {
    setSlots(value);
    const next = gridForSlots(Number(value));
    if (next) setGrid(next);
  };
  const gridOk = [grid.columns, grid.rows].every((n) => Number.isInteger(n) && n >= 1 && n <= MAX_GRID);
  const fits = gridOk ? standardSlotCount(grid.columns, grid.rows) : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (zoneId === NEW_ZONE && (!zoneCode.trim() || !zoneName.trim())) return setError('Nhập mã và tên khu vực.');
    if (!name.trim()) return setError('Nhập tên tầng.');
    if (!Number.isInteger(Number(level))) return setError('Cấp tầng phải là số nguyên (hầm là số âm).');
    if (!gridOk) return setError(`Số cột và số hàng từ 1 đến ${MAX_GRID}.`);
    setBusy(true);
    setError('');
    try {
      let zone = Number(zoneId);
      if (zoneId === NEW_ZONE) {
        zone = (await ownerStructureApi.createZone(lot.id, { code: zoneCode.trim().toUpperCase(), name: zoneName.trim(), isOutdoor: false })).id;
        // Tạo tầng lỗi thì lần bấm sau dùng lại khu vực vừa tạo, không tạo trùng.
        setZoneId(String(zone));
      }
      const floor = await ownerStructureApi.createFloor(zone, {
        name: name.trim(),
        level: Number(level),
        gridColumns: grid.columns,
        gridRows: grid.rows,
      });
      onDone(floor.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const field = (label: string, value: string, onChange: (v: string) => void, extra: { type?: 'number'; maxLength?: number } = {}) => (
    <label className={labelClass}>
      {label}
      <input className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} disabled={busy} {...extra} />
    </label>
  );
  const zoneOptions: [string, string][] = [...lot.zones.map((z): [string, string] => [String(z.id), `${z.code} · ${z.name}`]), [NEW_ZONE, '+ Khu vực mới']];
  // Khu vực vừa tạo (chưa có trong danh sách tải trước đó) vẫn phải hiện đúng.
  if (!zoneOptions.some(([v]) => v === zoneId)) zoneOptions.unshift([zoneId, `${zoneCode.toUpperCase()} · ${zoneName}`]);

  return (
    <form onSubmit={submit} noValidate className={`${cardClass} flex flex-col gap-4`} aria-label="Thêm tầng">
      <div>
        <h2 className="text-lg font-extrabold text-slate-900">{floorCount ? 'Thêm tầng' : 'Bãi chưa có tầng nào'}</h2>
        <p className="text-sm text-slate-500">
          {floorCount ? 'Tầng mới bắt đầu với lưới trống.' : 'Tạo khu vực và tầng đầu tiên để bắt đầu vẽ sơ đồ.'}
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {lot.zones.length > 0 && <Select label="Khu vực" value={zoneId} onChange={setZoneId} options={zoneOptions} />}
        {zoneId === NEW_ZONE && (
          <>
            {field('Tên khu vực', zoneName, setZoneName, { maxLength: 100 })}
            {field('Mã khu vực', zoneCode, setZoneCode, { maxLength: 10 })}
          </>
        )}
        {field('Tên tầng', name, setName, { maxLength: 100 })}
        {field('Cấp tầng (hầm là số âm)', level, setLevel, { type: 'number' })}
        {field('Số chỗ đỗ dự kiến', slots, changeSlots, { type: 'number' })}
        {field('Số cột lưới', String(grid.columns), (v) => setGrid((g) => ({ ...g, columns: Number(v) })), { type: 'number' })}
        {field('Số hàng lưới', String(grid.rows), (v) => setGrid((g) => ({ ...g, rows: Number(v) })), { type: 'number' })}
      </div>
      <p className="text-xs text-slate-500">
        {gridOk
          ? `Lưới ${grid.columns} × ${grid.rows} = ${grid.columns * grid.rows} ô, bố cục chuẩn chứa khoảng ${fits} chỗ (đã trừ tường, đường đi, cột).`
          : `Số cột và số hàng từ 1 đến ${MAX_GRID}.`}
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonClass('primary')} disabled={busy}>
          {busy ? 'Đang tạo…' : 'Tạo tầng'}
        </button>
        {onCancel && (
          <button type="button" className={buttonClass('ghost')} disabled={busy} onClick={onCancel}>
            Hủy
          </button>
        )}
      </div>
    </form>
  );
}
