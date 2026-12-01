import React, { useState } from 'react';
import { tr } from '@/i18n';
import { MAX_MODEL_BYTES, adminDecorationsApi } from '@/api/adminDecorationsApi';
import type { DecorationPlacement, LotDecorationDto } from '@/types/adminDecorations';
import { AdminButton } from '../../../../components/AdminButton';
import { AdminDialog } from '../../../../components/AdminDialog';
import { Banner } from '../../../../components/Banner';
import { SelectField } from '../../../../components/FormFields';
import { Panel } from '../../../../components/Panel';
import { useAdminToast } from '../../../../hooks/useAdminToast';
import { LayoutGrid } from './LayoutGrid';
import type { FloorModel, Point } from './layoutModel';

const SCALES = ['0.5', '1', '1.5', '2', '3', '5'];

type Placing = { kind: 'new'; file: File } | { kind: 'move'; decoration: LotDecorationDto };

interface DecorationsPanelProps {
  lotId: number;
  floor: FloorModel;
  /** Mọi vật của bãi; panel chỉ hiện vật của tầng đang chọn. */
  decorations: LotDecorationDto[];
  onChanged: () => void;
}

const placementOf = (d: LotDecorationDto, patch: Partial<DecorationPlacement>): DecorationPlacement => ({
  x: d.x,
  y: d.y,
  rotationDeg: d.rotationDeg,
  scale: d.scale,
  ...patch,
});

/** Vật trang trí 3D (.glb) của tầng: tải file rồi bấm ô trên lưới để đặt; xoay, đổi tỉ lệ, dời hoặc xóa. */
export const DecorationsPanel: React.FC<DecorationsPanelProps> = ({ lotId, floor, decorations, onChanged }) => {
  const toast = useAdminToast();
  const [placing, setPlacing] = useState<Placing | null>(null);
  const [removing, setRemoving] = useState<LotDecorationDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onFloor = decorations.filter((d) => d.floorId === floor.floorId);

  const run = async (action: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setPlacing(null);
      setRemoving(null);
      toast.show({ type: 'success', title: done, message: floor.floorName });
      onChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.glb') || file.size === 0 || file.size > MAX_MODEL_BYTES) {
      setError(tr('Choose a .glb file (glTF Binary) of at most 20 MB.'));
      return;
    }
    setError(null);
    setPlacing({ kind: 'new', file });
  };

  const placeAt = ({ x, y }: Point) => {
    if (!placing || busy) return;
    if (placing.kind === 'new') {
      void run(() => adminDecorationsApi.upload(lotId, floor.floorId, placing.file, { x, y, rotationDeg: 0, scale: 1 }), tr('Decoration added'));
    } else {
      const d = placing.decoration;
      void run(() => adminDecorationsApi.move(d.id, placementOf(d, { x, y })), tr('Decoration moved'));
    }
  };

  return (
    <Panel title={tr('Decorations')} description={tr('3D models shown in the 3D view. Changes apply immediately.')}>
      <div className="flex flex-col gap-3">
        <label className="adm-type-body-regular-12 flex flex-col gap-1 text-(--admin-text-secondary)">
          {tr('Add a model (.glb, up to 20 MB)')}
          <input
            type="file"
            accept=".glb,model/gltf-binary"
            disabled={busy}
            onChange={(e) => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
        {error && <Banner tone="danger">{error}</Banner>}
        {onFloor.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {onFloor.map((d) => (
              <li key={d.id} className="flex flex-wrap items-end gap-2">
                <span className="adm-type-body-strong mr-auto self-center text-(--admin-text-primary)">
                  {tr('{0} · column {1}, row {2} · {3}°', d.fileName, d.x + 1, d.y + 1, d.rotationDeg)}
                </span>
                <div className="w-28">
                  <SelectField
                    label={tr('Scale')}
                    value={String(d.scale)}
                    disabled={busy}
                    onChange={(v) => v && void run(() => adminDecorationsApi.move(d.id, placementOf(d, { scale: Number(v) })), tr('Decoration resized'))}
                    options={[...new Set([...SCALES, String(d.scale)])].map((s) => ({ value: s, label: `×${s}` }))}
                  />
                </div>
                <AdminButton
                  variant="secondary"
                  aria-label={tr('Rotate {0}', d.fileName)}
                  disabled={busy}
                  onClick={() => void run(() => adminDecorationsApi.move(d.id, placementOf(d, { rotationDeg: (d.rotationDeg + 90) % 360 })), tr('Decoration rotated'))}
                >
                  {tr('Rotate 90°')}
                </AdminButton>
                <AdminButton variant="secondary" aria-label={tr('Move {0}', d.fileName)} disabled={busy} onClick={() => setPlacing({ kind: 'move', decoration: d })}>
                  {tr('Move')}
                </AdminButton>
                <AdminButton variant="ghost" icon="trash" aria-label={tr('Delete {0}', d.fileName)} disabled={busy} onClick={() => setRemoving(d)}>
                  {tr('Delete')}
                </AdminButton>
              </li>
            ))}
          </ul>
        )}
        {placing && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2" role="status">
              <span className="adm-type-body-strong text-(--admin-text-primary)">
                {busy ? tr('Saving…') : tr('Click a cell to place {0}.', placing.kind === 'new' ? placing.file.name : placing.decoration.fileName)}
              </span>
              <AdminButton variant="ghost" disabled={busy} onClick={() => setPlacing(null)}>
                {tr('Cancel')}
              </AdminButton>
            </div>
            <LayoutGrid
              model={floor.model}
              showState={false}
              markers={onFloor.map((d) => ({ id: d.id, x: d.x, y: d.y, label: d.fileName }))}
              edit={{
                onStart: placeAt,
                onActivate: placeAt,
                onMove: () => {},
                onEnd: () => {},
                onCancel: () => {},
                onDragTool: () => {},
                onDropTool: () => {},
                ghost: null,
                marquee: null,
              }}
            />
          </div>
        )}
      </div>
      <AdminDialog
        open={removing !== null}
        title={tr('Delete decoration?')}
        description={tr('{0} is removed from this lot and its file is deleted.', removing?.fileName ?? '')}
        destructive
        confirmLabel={tr('Delete')}
        submitting={busy}
        error={error}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && void run(() => adminDecorationsApi.remove(removing.id), tr('Decoration deleted'))}
      />
    </Panel>
  );
};
