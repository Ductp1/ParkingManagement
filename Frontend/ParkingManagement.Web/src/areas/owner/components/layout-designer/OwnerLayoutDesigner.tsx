import { useState } from 'react';
import { adminLayoutApi } from '@/api/adminLayoutApi';
import { ownerStructureApi } from '@/api/ownerStructureApi';
import { LayoutGrid } from '@/areas/admin/pages/operations/lots/layout/LayoutGrid';
import { fromDto, isSlot, type FloorModel } from '@/areas/admin/pages/operations/lots/layout/layoutModel';
import { AddFloorForm } from './AddFloorForm';
import { OwnerLayoutEditor } from './OwnerLayoutEditor';
import { Alert, Legend } from './ui';
import { OWNER_GRID_VARS, buttonClass, cardClass, toggleClass, toggleGroupClass } from './styles';
import { useLoad } from './useLoad';

/** US-059: chủ bãi thêm tầng, xem và thiết kế sơ đồ bãi của mình. Máy chủ chỉ cho đúng chủ bãi sửa. */
export function OwnerLayoutDesigner({ lotId }: { lotId: number }) {
  const tree = useLoad(() => ownerStructureApi.getHierarchy(lotId), String(lotId));
  const floorRefs = (tree.data?.zones ?? []).flatMap((zone) => zone.floors.map((floor) => ({ zone, floor })));
  const floorKey = floorRefs.map((r) => r.floor.id).join(',');
  const layouts = useLoad(() => Promise.all(floorRefs.map((r) => adminLayoutApi.getLayout(r.floor.id))), floorKey || null);
  const [floorId, setFloorId] = useState<number | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');

  const error = tree.error ?? layouts.error;
  if (error) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert tone="error">{`Không tải được sơ đồ: ${error}`}</Alert>
        <button
          type="button"
          className={buttonClass('secondary')}
          onClick={() => {
            tree.reload();
            layouts.reload();
          }}
        >
          Thử lại
        </button>
      </div>
    );
  }
  const loading = <p className="text-sm text-slate-500">Đang tải sơ đồ bãi…</p>;
  if (!tree.data) return loading;

  const added = (id: number) => {
    setAdding(false);
    setFloorId(id);
    setNotice('Đã tạo tầng. Bấm “Thiết kế tầng này” để vẽ đường và ô đỗ.');
    tree.reload();
  };

  if (floorRefs.length === 0) {
    return (
      <div style={OWNER_GRID_VARS}>
        <AddFloorForm lot={tree.data} onDone={added} />
      </div>
    );
  }
  if (!layouts.data) return loading;

  const floors: FloorModel[] = layouts.data.map((d) => ({ floorId: d.floorId, floorName: d.floorName, level: d.level, model: fromDto(d) }));
  const current = layouts.data.find((d) => d.floorId === floorId) ?? layouts.data[0];
  const floor = floors.find((f) => f.floorId === current.floorId) ?? floors[0];

  if (editing) {
    return (
      <div style={OWNER_GRID_VARS}>
        <OwnerLayoutEditor
          key={floor.floorId}
          floor={floor}
          floors={floors}
          declaredSlots={tree.data.totalSlots}
          onClose={() => setEditing(false)}
          onPublished={() => {
            setEditing(false);
            setNotice(`Đã xuất bản sơ đồ ${floor.floorName}.`);
            tree.reload();
            layouts.reload();
          }}
        />
      </div>
    );
  }

  const slots = current.cells.filter(isSlot).length;
  const version =
    current.versionNo > 0 && current.publishedAtUtc
      ? `Bản v${current.versionNo}, xuất bản ${new Date(current.publishedAtUtc).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}`
      : 'Chưa xuất bản';

  return (
    <div className="flex flex-col gap-4" style={OWNER_GRID_VARS}>
      {notice && <Alert tone="success">{notice}</Alert>}
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Tầng" className={`${toggleGroupClass} mr-auto`}>
          {floorRefs.map(({ zone, floor: f }) => (
            <button key={f.id} type="button" className={toggleClass(f.id === current.floorId)} aria-pressed={f.id === current.floorId} onClick={() => setFloorId(f.id)}>
              {`${zone.code} · ${f.name}${zone.isClosed || f.isClosed ? ' (đang đóng)' : ''}`}
            </button>
          ))}
        </div>
        <button type="button" className={buttonClass('secondary')} aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
          Thêm tầng
        </button>
        <button
          type="button"
          className={buttonClass('primary')}
          onClick={() => {
            setNotice('');
            setEditing(true);
          }}
        >
          Thiết kế tầng này
        </button>
      </div>
      {adding && <AddFloorForm lot={tree.data} onDone={added} onCancel={() => setAdding(false)} />}

      <section className={`${cardClass} flex flex-col gap-3`} aria-label="Sơ đồ đang áp dụng">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900">{`${current.floorName} (cấp ${current.level})`}</h2>
          <p className="text-xs text-slate-500">{`${version} · ${slots} ô đỗ`}</p>
        </div>
        {floor.model.cells.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
            Tầng đang trống. Bấm “Thiết kế tầng này” để vẽ đường, cổng và ô đỗ.
          </p>
        ) : (
          <LayoutGrid model={floor.model} showState />
        )}
        <Legend />
      </section>
    </div>
  );
}
