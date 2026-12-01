import React, { useState } from 'react';
import { tr } from '@/i18n';
import { PersonName } from '../../../../components/Names';
import { adminLayoutApi } from '@/api/adminLayoutApi';
import type { ZoneHierarchyDto } from '@/types/adminOperations';
import type { LayoutVersionSummaryDto } from '@/types/ownerLayout';
import { ActionDialog } from '../../../../components/ActionDialog';
import { AdminButton } from '../../../../components/AdminButton';
import { AdminDialog } from '../../../../components/AdminDialog';
import { CellText, CellTwoLine, DataTable } from '../../../../components/DataTable';
import { SelectField, TextField, ToggleField } from '../../../../components/FormFields';
import { QueryState } from '../../../../components/PageLayout';
import { useAdminQuery } from '../../../../hooks/useAdminQuery';
import { formatDateTimeIct } from '../../../../utils/format';
import { MAX_GRID, gridForSlots, standardSlotCount, type FloorModel } from './layoutModel';

const NEW_ZONE = 'new';

interface AddFloorDialogProps {
  lotId: number;
  zones: ZoneHierarchyDto[];
  /** Tổng số chỗ chủ bãi khai và số ô đã có ở các tầng khác – gợi ý số chỗ cho tầng mới. */
  declaredSlots: number;
  existingSlots: number;
  onClose: () => void;
  onDone: (floorId: number) => void;
}

/** Thêm tầng vào khu có sẵn, hoặc tạo khu mới rồi thêm tầng. */
export const AddFloorDialog: React.FC<AddFloorDialogProps> = ({ lotId, zones, declaredSlots, existingSlots, onClose, onDone }) => {
  const suggested = Math.max(1, declaredSlots - existingSlots);
  const initialGrid = gridForSlots(suggested);
  const [zoneId, setZoneId] = useState(zones.length ? String(zones[0].id) : NEW_ZONE);
  const [zoneCode, setZoneCode] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [outdoor, setOutdoor] = useState(false);
  const [name, setName] = useState('');
  const [level, setLevel] = useState('0');
  // Nhập số chỗ → tự tính lưới đủ chứa bằng bố cục chuẩn; sửa tay cột / hàng thì thôi tự tính.
  const [slots, setSlots] = useState(String(suggested));
  const [columns, setColumns] = useState(String(initialGrid?.columns ?? 12));
  const [rows, setRows] = useState(String(initialGrid?.rows ?? 6));
  const [gridTouched, setGridTouched] = useState(false);
  const onSlots = (value: string) => {
    setSlots(value);
    const grid = gridTouched ? null : gridForSlots(Number(value));
    if (grid) {
      setColumns(String(grid.columns));
      setRows(String(grid.rows));
    }
  };
  const gridC = Number(columns);
  const gridR = Number(rows);
  const gridOk = Number.isInteger(gridC) && Number.isInteger(gridR) && gridC > 0 && gridR > 0;
  const fits = gridOk ? standardSlotCount(gridC, gridR) : 0;
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  // Khu vừa tạo (tạo tầng lỗi thì thử lại không tạo khu lần nữa).
  const [createdZone, setCreatedZone] = useState<{ id: number; label: string } | null>(null);

  const required = (v: string) => (v.trim() === '' ? tr('Required.') : null);
  const whole = (v: string, min: number, max: number) =>
    v.trim() !== '' && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max ? null : tr('A whole number from {0} to {1}.', min, max);
  const isNew = zoneId === NEW_ZONE;
  const errors = {
    zoneCode: isNew ? required(zoneCode) : null,
    zoneName: isNew ? required(zoneName) : null,
    name: required(name),
    level: whole(level, -10, 50),
    columns: whole(columns, 1, MAX_GRID),
    rows: whole(rows, 1, MAX_GRID),
  };
  const show = (message: string | null) => (submitted ? message : null);

  const confirm = async () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    setSubmitting(true);
    setApiError(null);
    try {
      let target = Number(zoneId);
      if (isNew) {
        const zone = await adminLayoutApi.createZone(lotId, { code: zoneCode.trim(), name: zoneName.trim(), isOutdoor: outdoor });
        target = zone.id;
        setCreatedZone({ id: zone.id, label: `${zoneCode.trim()} · ${zoneName.trim()}` });
        setZoneId(String(zone.id));
      }
      const floor = await adminLayoutApi.createFloor(target, {
        name: name.trim(),
        level: Number(level),
        gridColumns: Number(columns),
        gridRows: Number(rows),
      });
      onDone(floor.id);
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const zoneOptions = [
    ...zones.map((z) => ({ value: String(z.id), label: `${z.code} · ${z.name}` })),
    ...(createdZone ? [{ value: String(createdZone.id), label: createdZone.label }] : []),
    { value: NEW_ZONE, label: tr('New zone…') },
  ];

  return (
    <AdminDialog
      open
      size={640}
      title={tr('Add floor')}
      description={tr('The floor starts empty; design its layout after it is created.')}
      confirmLabel={tr('Add floor')}
      onClose={onClose}
      onConfirm={confirm}
      submitting={submitting}
      error={apiError}
    >
      <SelectField label={tr('Zone')} required value={zoneId} onChange={(v) => v && setZoneId(v)} options={zoneOptions} />
      {isNew && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <TextField label={tr('Zone code')} required value={zoneCode} onChange={setZoneCode} maxLength={10} error={show(errors.zoneCode)} />
            <TextField label={tr('Zone name')} required value={zoneName} onChange={setZoneName} maxLength={100} error={show(errors.zoneName)} />
          </div>
          <ToggleField label={tr('Outdoor zone')} checked={outdoor} onChange={setOutdoor} />
        </>
      )}
      <div className="grid grid-cols-2 gap-4">
        <TextField label={tr('Floor name')} required value={name} onChange={setName} maxLength={100} placeholder="B1" error={show(errors.name)} />
        <TextField label={tr('Level')} type="number" required value={level} onChange={setLevel} helper={tr('0 = ground, -1 = basement 1')} error={show(errors.level)} />
      </div>
      <TextField
        label={tr('Parking slots on this floor')}
        type="number"
        value={slots}
        onChange={onSlots}
        helper={tr('The lot declares {0} spaces; other floors already have {1}. The grid below is sized to fit.', declaredSlots, existingSlots)}
      />
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label={tr('Grid columns')}
          type="number"
          required
          value={columns}
          onChange={(v) => {
            setGridTouched(true);
            setColumns(v);
          }}
          error={show(errors.columns)}
        />
        <TextField
          label={tr('Grid rows')}
          type="number"
          required
          value={rows}
          onChange={(v) => {
            setGridTouched(true);
            setRows(v);
          }}
          error={show(errors.rows)}
        />
      </div>
      {gridOk && (
        <p className="adm-type-body-small m-0 text-(--admin-text-secondary)">
          {`${gridC} × ${gridR} = ${gridC * gridR} grid cells → about ${fits} parking slots with “Generate standard layout” (walls, aisles and pillars take the rest).`}
          {Number(slots) > fits && fits > 0 && tr(' That is {0} fewer than you asked for – enlarge the grid.', Number(slots) - fits)}
        </p>
      )}
    </AdminDialog>
  );
};

/** Lịch sử phiên bản đã xuất bản + khôi phục. */
export const VersionsDialog: React.FC<{ floor: FloorModel; onClose: () => void; onRestored: (versionNo: number) => void }> = ({
  floor,
  onClose,
  onRestored,
}) => {
  const query = useAdminQuery(() => adminLayoutApi.versions(floor.floorId), [floor.floorId], (d) => !d.some((v) => v.isPublished));
  const [restoring, setRestoring] = useState<LayoutVersionSummaryDto | null>(null);
  const published = (query.data ?? []).filter((v) => v.isPublished).sort((a, b) => b.versionNo - a.versionNo);

  if (restoring) {
    return (
      <ActionDialog
        open
        title={tr('Restore version {0}?', restoring.versionNo)}
        description={tr('It is published again as a new version and parking slots are synchronised with it.')}
        confirmLabel={tr('Restore')}
        field={{ label: tr('Reason'), required: true, placeholder: tr('Why restore this version?'), maxLength: 500 }}
        onClose={() => setRestoring(null)}
        onSubmit={async (note) => {
          await adminLayoutApi.rollback(floor.floorId, restoring.versionNo, note);
          onRestored(restoring.versionNo);
        }}
      />
    );
  }

  return (
    <AdminDialog open size={640} title={tr('Layout versions · {0}', floor.floorName)} cancelLabel={tr('Close')} onClose={onClose}>
      {query.status !== 'ready' ? (
        <QueryState
          status={query.status}
          error={query.error}
          onRetry={query.refetch}
          copy={{ emptyTitle: tr('No published version'), emptyMessage: tr('This floor has not been published yet.'), errorTitle: tr('Could not load versions'), service: 'ParkingService' }}
        />
      ) : (
        <DataTable
          bare
          rows={published}
          rowKey={(v) => v.id}
          columns={[
            { key: 'version', header: tr('Version'), width: 90, render: (v) => <CellText>{`v${v.versionNo}`}</CellText> },
            {
              key: 'published',
              header: tr('Published'),
              width: 170,
              render: (v) => <CellTwoLine primary={v.publishedAtUtc ? formatDateTimeIct(v.publishedAtUtc) : '—'} secondary={<PersonName id={v.createdByUserId} />} />,
            },
            { key: 'note', header: tr('Note'), render: (v) => <CellText>{v.changeNote ?? '—'}</CellText> },
            {
              key: 'restore',
              header: '',
              width: 100,
              render: (v) =>
                v === published[0] ? (
                  <CellText>{tr('Current')}</CellText>
                ) : (
                  <AdminButton variant="ghost" icon="refresh" onClick={() => setRestoring(v)}>
                    {tr('Restore')}
                  </AdminButton>
                ),
            },
          ]}
        />
      )}
    </AdminDialog>
  );
};
