import { useState } from 'react';
import { adminLayoutApi } from '@/api/adminLayoutApi';
import { LayoutGrid, TOOL_DRAG_TYPE } from '@/areas/admin/pages/operations/lots/layout/LayoutGrid';
import {
  DIRECTIONS,
  MAX_GRID,
  SLOT_TYPES,
  VEHICLE_TYPES,
  canRemoveEdge,
  detectPrefix,
  fromDto,
  isSlot,
  rampTargetOf,
  removeLastSlots,
  resizeEdge,
  toCells,
  validateLayout,
  type FloorModel,
  type LayoutModel,
  type Side,
} from '@/areas/admin/pages/operations/lots/layout/layoutModel';
import { useLayoutEditing, type Tool } from '@/areas/admin/pages/operations/lots/layout/useLayoutEditing';
import { useLayoutShortcuts } from '@/areas/admin/pages/operations/lots/layout/useLayoutShortcuts';
import { accessErrors, layoutForSlots } from './ownerLayoutRules';
import { DIRECTION_LABELS, SIDE_LABELS, SLOT_TYPE_LABELS, TOOL_LABELS, VEHICLE_LABELS, VI_LAYOUT_MESSAGES } from './ownerLayoutText';
import { Alert, ConfirmDialog, Legend, Select } from './ui';
import { buttonClass, cardClass, inputClass, labelClass, toggleClass, toggleGroupClass } from './styles';
import { useLoad } from './useLoad';

const SIDES: Side[] = ['top', 'bottom', 'left', 'right'];
const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const snapshot = (m: LayoutModel) => JSON.stringify([m.columns, m.rows, toCells(m)]);
const entries = (values: readonly string[], labels: Record<string, string>) => values.map((v): [string, string] => [v, labels[v] ?? v]);

export interface OwnerLayoutEditorProps {
  /** Tầng đang sửa với sơ đồ đang áp dụng. */
  floor: FloorModel;
  floors: FloorModel[];
  /** Tổng số chỗ đã khai khi đăng ký bãi. */
  declaredSlots: number;
  onClose: () => void;
  onPublished: () => void;
}

function EditorBody({ floor, floors, draft, declaredSlots, onClose, onPublished }: OwnerLayoutEditorProps & { draft: LayoutModel }) {
  const [saved, setSaved] = useState(() => snapshot(draft));
  const [prefix] = useState(() => detectPrefix(draft));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [dialog, setDialog] = useState<'publish' | 'discard' | 'close' | 'auto' | null>(null);
  const editing = useLayoutEditing(draft, prefix);
  const { model, tool, selected } = editing;
  useLayoutShortcuts(editing, dialog !== null);

  const tools: Tool[] = ['select', 'slot', 'road', 'entry', 'exit', ...(floors.length > 1 ? (['ramp'] as const) : []), 'eraser'];
  const checked = validateLayout(model, floor.model, { floorId: floor.floorId, level: floor.level, floors }, VI_LAYOUT_MESSAGES);
  const errors = checked.errors; // luật máy chủ: chặn cả lưu nháp
  const access = accessErrors(model); // đường đi: chỉ chặn xuất bản
  const warnings = checked.warnings.filter(Boolean);
  const dirty = snapshot(model) !== saved;
  const single = selected.length === 1 ? selected[0] : null;

  const slotCount = model.cells.filter(isSlot).length;
  const otherSlots = floors.filter((f) => f.floorId !== floor.floorId).reduce((n, f) => n + f.model.cells.filter(isSlot).length, 0);
  const total = otherSlots + slotCount;
  const missing = declaredSlots - total;
  const target = declaredSlots - otherSlots;
  const auto = target > 0 ? layoutForSlots(target, prefix) : null;

  const run = async (action: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    setApiError(null);
    setNotice('');
    try {
      await action();
      done();
    } catch (err: unknown) {
      setApiError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const closeDialog = () => {
    setDialog(null);
    setApiError(null);
  };
  const applyAuto = () => {
    if (auto) editing.apply(() => auto);
    closeDialog();
  };
  const payload = (changeNote: string) => ({ columns: model.columns, rows: model.rows, cells: toCells(model), changeNote });

  return (
    <div className="flex flex-col gap-4">
      <section className={`${cardClass} flex flex-col gap-4`} aria-label="Trình vẽ sơ đồ">
        <div className="flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h2 className="text-lg font-extrabold text-slate-900">{`Đang thiết kế ${floor.floorName} (cấp ${floor.level})`}</h2>
            <p className="text-sm text-slate-600" role="status">
              {`Tầng này ${slotCount} ô · cả bãi ${total} / ${declaredSlots} ô đã khai`}
              {missing > 0 ? ` – còn thiếu ${missing}` : missing < 0 ? ` – dư ${-missing}` : ' – đủ'}
            </p>
          </div>
          {auto && (
            <button type="button" className={buttonClass('primary')} onClick={() => (model.cells.length ? setDialog('auto') : applyAuto())}>
              {`Tự tạo sơ đồ ${target} ô`}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="toolbar" aria-label="Công cụ vẽ" className={toggleGroupClass}>
            {tools.map((t) => (
              <button
                key={t}
                type="button"
                className={toggleClass(tool === t)}
                aria-pressed={tool === t}
                onClick={() => editing.setTool(t)}
                draggable={t !== 'select'}
                onDragStart={(e) => e.dataTransfer.setData(TOOL_DRAG_TYPE, t)}
              >
                {TOOL_LABELS[t]}
              </button>
            ))}
          </div>
          <button type="button" className={buttonClass('secondary')} onClick={editing.undo} disabled={!editing.canUndo}>
            Hoàn tác
          </button>
          <button type="button" className={buttonClass('secondary')} onClick={editing.redo} disabled={!editing.canRedo}>
            Làm lại
          </button>
        </div>
        <p className="text-xs text-slate-500">
          Chọn công cụ rồi bấm hoặc kéo trên lưới để vẽ (Shift + kéo tô cả vùng). Công cụ “Chọn”: kéo để chọn và di chuyển ô, phím Delete để
          xóa. Mỗi ô đỗ phải giáp đường nối từ cổng vào tới cổng ra.
        </p>

        <LayoutGrid model={model} showState={false} selected={selected} edit={editing.grid} />
        <Legend />

        <fieldset className="m-0 flex flex-wrap items-center gap-x-4 gap-y-2 border-0 p-0">
          <legend className="mb-1 text-xs font-bold text-slate-700">{`Lưới ${model.columns} × ${model.rows} – thêm / bớt ở cạnh`}</legend>
          {SIDES.map((side) => {
            const row = side === 'top' || side === 'bottom';
            const line = row ? 'hàng' : 'cột';
            return (
              <div key={side} className="flex items-center gap-1.5">
                <span className="w-10 text-xs text-slate-600">{SIDE_LABELS[side]}</span>
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  aria-label={`Bớt ${line} cạnh ${SIDE_LABELS[side].toLowerCase()}`}
                  disabled={!canRemoveEdge(model, side)}
                  onClick={() => editing.apply((m) => resizeEdge(m, side, -1))}
                >
                  −
                </button>
                <button
                  type="button"
                  className={buttonClass('secondary')}
                  aria-label={`Thêm ${line} cạnh ${SIDE_LABELS[side].toLowerCase()}`}
                  disabled={(row ? model.rows : model.columns) >= MAX_GRID}
                  onClick={() => editing.apply((m) => resizeEdge(m, side, 1))}
                >
                  +
                </button>
              </div>
            );
          })}
        </fieldset>
      </section>

      {single && isSlot(single) && (
        <section className={cardClass} aria-label="Ô đỗ đang chọn">
          <h3 className="mb-3 text-sm font-extrabold text-slate-900">Ô đỗ đang chọn</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className={labelClass}>
              Mã ô
              <input className={inputClass} value={single.code ?? ''} maxLength={20} onChange={(e) => editing.patchSelected({ code: e.target.value.toUpperCase() })} />
            </label>
            <Select label="Loại ô" value={single.slotType ?? ''} onChange={(v) => editing.patchSelected({ slotType: v || null })} options={entries(SLOT_TYPES, SLOT_TYPE_LABELS)} />
            <Select label="Xe lớn nhất" value={single.maxVehicleType ?? ''} onChange={(v) => editing.patchSelected({ maxVehicleType: v || null })} options={entries(VEHICLE_TYPES, VEHICLE_LABELS)} />
          </div>
        </section>
      )}
      {single?.type === 'ramp' && (
        <section className={cardClass} aria-label="Dốc đang chọn">
          <h3 className="mb-3 text-sm font-extrabold text-slate-900">Dốc đang chọn</h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Dẫn tới"
              value={rampTargetOf(single)}
              onChange={(v) => v && editing.patchSelected({ rampTo: v })}
              options={[
                ['up', 'Tầng trên'],
                ['down', 'Tầng dưới'],
              ]}
            />
            <Select label="Hướng lên dốc" value={single.direction ?? ''} onChange={(v) => v && editing.patchSelected({ direction: v })} options={entries(DIRECTIONS, DIRECTION_LABELS)} />
          </div>
        </section>
      )}

      {errors.length > 0 && <Alert tone="error">{errors.join(' ')}</Alert>}
      {access.length > 0 && <Alert tone="error">{`Chưa thể xuất bản. ${access.join(' ')}`}</Alert>}
      {warnings.length > 0 && <Alert tone="warning">{warnings.join(' ')}</Alert>}
      {missing < 0 && (
        <Alert tone="warning">
          {`Sơ đồ nhiều hơn ${-missing} ô so với số đã khai. Giữ nếu khảo sát xác nhận, hoặc `}
          <button type="button" className="cursor-pointer font-bold underline" onClick={() => editing.apply((m) => removeLastSlots(m, Math.min(-missing, slotCount)))}>
            {`bỏ ${Math.min(-missing, slotCount)} ô cuối`}
          </button>
          .
        </Alert>
      )}
      {apiError && dialog === null && <Alert tone="error">{apiError}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <div className={`${cardClass} flex flex-wrap items-center gap-2`}>
        <span className="mr-auto text-xs text-slate-500">{dirty ? 'Có thay đổi chưa lưu.' : ''}</span>
        <button type="button" className={buttonClass('ghost')} disabled={busy} onClick={() => (dirty ? setDialog('close') : onClose())}>
          Đóng trình vẽ
        </button>
        <button type="button" className={buttonClass('ghost')} disabled={busy} onClick={() => setDialog('discard')}>
          Bỏ bản nháp
        </button>
        <button
          type="button"
          className={buttonClass('secondary')}
          disabled={busy || errors.length > 0}
          onClick={() =>
            void run(
              () => adminLayoutApi.saveDraft(floor.floorId, payload('Chủ bãi lưu nháp')),
              () => {
                setSaved(snapshot(model));
                setNotice('Đã lưu nháp. Tài xế vẫn thấy sơ đồ đang áp dụng.');
              }
            )
          }
        >
          Lưu nháp
        </button>
        <button type="button" className={buttonClass('primary')} disabled={busy || errors.length > 0 || access.length > 0} onClick={() => setDialog('publish')}>
          Xuất bản
        </button>
      </div>

      {dialog === 'publish' && (
        <ConfirmDialog
          title="Xuất bản sơ đồ"
          description={`${floor.floorName} sẽ dùng sơ đồ mới với ${slotCount} ô đỗ. Ô đỗ được tạo, cập nhật hoặc tắt theo mã ô.`}
          confirmLabel="Xuất bản"
          busy={busy}
          error={apiError}
          disabled={!note.trim()}
          onClose={closeDialog}
          onConfirm={() => void run(() => adminLayoutApi.publish(floor.floorId, payload(note.trim())), onPublished)}
        >
          <label className={labelClass}>
            Ghi chú thay đổi *
            <input className={inputClass} value={note} maxLength={500} placeholder="Tầng này đã thay đổi gì?" onChange={(e) => setNote(e.target.value)} />
          </label>
        </ConfirmDialog>
      )}
      {dialog === 'auto' && (
        <ConfirmDialog
          title={`Tạo sơ đồ ${target} ô?`}
          description="Hình đang vẽ được thay bằng sơ đồ chuẩn có tường, cổng vào, cổng ra và đường đi tới mọi ô. Có thể hoàn tác."
          confirmLabel="Thay hình vẽ"
          onClose={closeDialog}
          onConfirm={applyAuto}
        />
      )}
      {dialog === 'discard' && (
        <ConfirmDialog
          title="Bỏ bản nháp?"
          description="Bản nháp đã lưu và các thay đổi chưa lưu sẽ bị xóa. Sơ đồ đang áp dụng giữ nguyên."
          confirmLabel="Bỏ bản nháp"
          cancelLabel="Tiếp tục vẽ"
          danger
          busy={busy}
          error={apiError}
          onClose={closeDialog}
          onConfirm={() => void run(() => adminLayoutApi.discardDraft(floor.floorId), onClose)}
        />
      )}
      {dialog === 'close' && (
        <ConfirmDialog
          title="Đóng mà không lưu?"
          description="Thay đổi từ lần lưu nháp gần nhất sẽ mất."
          confirmLabel="Đóng trình vẽ"
          cancelLabel="Tiếp tục vẽ"
          danger
          onClose={closeDialog}
          onConfirm={onClose}
        />
      )}
    </div>
  );
}

/** Trình thiết kế một tầng phía chủ bãi: mở bản nháp (nếu có), vẽ, lưu nháp, xuất bản. Thao tác vẽ dùng chung với Admin. */
export function OwnerLayoutEditor(props: OwnerLayoutEditorProps) {
  const draft = useLoad(() => adminLayoutApi.getDraft(props.floor.floorId), String(props.floor.floorId));
  if (draft.data) return <EditorBody {...props} draft={fromDto(draft.data)} />;
  return (
    <div className="flex flex-col items-start gap-3">
      {draft.error ? <Alert tone="error">{`Không tải được bản nháp: ${draft.error}`}</Alert> : <p className="text-sm text-slate-500">Đang tải bản nháp…</p>}
      <div className="flex gap-2">
        {draft.error && (
          <button type="button" className={buttonClass('secondary')} onClick={draft.reload}>
            Thử lại
          </button>
        )}
        <button type="button" className={buttonClass('ghost')} onClick={props.onClose}>
          Quay lại sơ đồ
        </button>
      </div>
    </div>
  );
}
