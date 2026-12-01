import React, { useMemo } from 'react';
import { tr } from '@/i18n';
import { adminOperationsApi } from '@/api/adminOperationsApi';
import { GateDeviceStatus, GateDeviceType, ParkingSessionStatus } from '@/types/adminEnums';
import type { AdminGateDeviceDto, AdminParkingSessionDto } from '@/types/adminOperations';
import { ListScreen, QueryState } from '../../../components/PageLayout';
import { FilterColumn, FilterPanel } from '../../../components/FilterColumn';
import { SearchBox, ToolbarRow, ToolbarSelect } from '../../../components/Toolbar';
import { SubTabs } from '../../../components/SubTabs';
import { CellAmount, CellMono, CellMuted, CellStatus, CellText, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { Pagination } from '../../../components/Pagination';
import { LotPicker } from '../../../components/LotPicker';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { ACTIVE_AND_SUSPENDED, useLotOptions } from '../../../hooks/useLotOptions';
import { DEFAULT_PAGE_SIZE, useListParams } from '../../../hooks/useListParams';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatShortDateTime, formatVnd } from '../../../utils/format';
import { GATE_SUB_TABS } from './gateTabs';


const SESSION_STATUSES = Object.values(ParkingSessionStatus);
const isSessionStatus = (v: string): v is ParkingSessionStatus => (SESSION_STATUSES as string[]).includes(v);

/** Cột phiên gửi xe; tên bãi tra từ lots-summary (chưa có thì để trống, không hiện id thô). */
const sessionColumns = (lotName: (id: number) => string | undefined): DataTableColumn<AdminParkingSessionDto>[] => [
  { key: 'code', header: tr('Session'), render: (r) => <CellMono>{r.code}</CellMono> },
  { key: 'plate', header: tr('Plate'), render: (r) => <CellText>{r.plateDisplay || r.plateNumber}</CellText> },
  {
    key: 'lot',
    header: tr('Lot'),
    // Tên bãi tối thiểu 140px để không xuống dòng từng từ; màn hẹp thì bảng cuộn ngang bên trong.
    render: (r) => (
      <span className="inline-block min-w-[140px]">
        <CellText>{lotName(r.parkingLotId) ?? tr('Lot {0}', r.parkingLotId)}</CellText>
      </span>
    ),
  },
  { key: 'booking', header: tr('Booking'), render: (r) => <CellText>{r.bookingCode ?? (r.isWalkIn ? tr('Walk-in') : '—')}</CellText> },
  { key: 'entry', header: tr('Entry'), render: (r) => <CellMuted>{formatShortDateTime(r.entryAtUtc)}</CellMuted> },
  { key: 'exit', header: tr('Exit'), render: (r) => <CellMuted>{formatShortDateTime(r.exitAtUtc)}</CellMuted> },
  { key: 'method', header: tr('In / out method'), render: (r) => <CellText>{humanizeEnum(r.checkInMethod)}</CellText> },
  { key: 'fee', header: tr('Fee'), render: (r) => <CellAmount>{formatVnd(r.fee)}</CellAmount> },
  { key: 'status', header: tr('Status'), render: (r) => <CellStatus value={r.status} /> },
];

/** Operations / Gate Activity / Sessions – GET /api/v1/gate/admin/sessions: mặc định mọi bãi, mọi trạng thái, mới vào trước. */
export const GateSessionsPage: React.FC = () => {
  const params = useListParams();
  const lot = params.get('lot');
  const lotId = Number(lot) > 0 ? Number(lot) : undefined;
  const statusParam = params.get('status');
  const status = isSessionStatus(statusParam) ? statusParam : undefined;
  const walkIn = params.get('walkIn');
  const search = params.get('q').trim();
  const page = params.page;

  const query = useAdminQuery(
    () =>
      adminOperationsApi.getSessions({
        parkingLotId: lotId,
        status,
        isWalkIn: walkIn === '' ? undefined : walkIn === 'yes',
        search: search || undefined,
        page,
        pageSize: DEFAULT_PAGE_SIZE,
      }),
    [lotId, status, walkIn, search, page],
    (d) => d.items.length === 0
  );
  // US-081: bộ chọn bãi + tên bãi trong bảng, cùng nguồn lots-summary với màn Parking Lots.
  const lotOptions = useLotOptions(ACTIVE_AND_SUSPENDED);
  const columns = useMemo(() => sessionColumns((id) => lotOptions.byId(id)?.name), [lotOptions]);

  return (
    <ListScreen
      title={tr('Gate Activity')}
      subtitle={tr('Vehicles entering and leaving, newest first')}
      top={<SubTabs tabs={GATE_SUB_TABS} />}
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Session status')}
            value={status ?? ''}
            onChange={(v) => params.set({ status: v || null })}
            options={[{ value: '', label: tr('All') }, ...SESSION_STATUSES.map((s) => ({ value: s, label: humanizeEnum(s) }))]}
          />
        </FilterColumn>
      }
      toolbar={
        <ToolbarRow>
          <SearchBox placeholder={tr('Search session, plate, booking…')} value={params.get('q')} onSearch={(q) => params.set({ q: q || null })} />
          <LotPicker
            value={lot}
            lots={lotOptions.lots}
            loading={lotOptions.query.status === 'loading'}
            emptyLabel={tr('All lots')}
            onChange={(v) => params.set({ lot: v || null })}
          />
          <ToolbarSelect
            label={tr('Walk-in')}
            value={walkIn}
            onChange={(v) => params.set({ walkIn: v || null })}
            options={[
              { value: '', label: tr('Any') },
              { value: 'yes', label: tr('Yes') },
              { value: 'no', label: tr('No') },
            ]}
          />
        </ToolbarRow>
      }
    >
      <DataTable
        columns={columns}
        rows={query.status === 'ready' ? (query.data?.items ?? []) : []}
        rowKey={(r) => r.id}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{ emptyTitle: tr('No sessions'), emptyMessage: tr('Vehicles appear here after check-in at a gate.'), errorTitle: tr('Could not load sessions'), service: 'GateService' }}
          />
        }
        footer={
          query.status === 'ready' && (
            <Pagination page={page} pageSize={DEFAULT_PAGE_SIZE} totalCount={query.data?.total ?? 0} onPageChange={params.setPage} />
          )
        }
      />
    </ListScreen>
  );
};

const DEVICE_TYPES = Object.values(GateDeviceType);
const DEVICE_STATUSES = Object.values(GateDeviceStatus);

const deviceColumns = (lotName: (id: number) => string | undefined): DataTableColumn<AdminGateDeviceDto>[] => [
  { key: 'code', header: tr('Code'), render: (r) => <CellMono>{r.code}</CellMono> },
  { key: 'name', header: tr('Name'), render: (r) => <CellText>{r.name}</CellText> },
  { key: 'lot', header: tr('Lot'), render: (r) => <CellText>{lotName(r.parkingLotId) ?? tr('Lot {0}', r.parkingLotId)}</CellText> },
  { key: 'type', header: tr('Type'), render: (r) => <CellText>{humanizeEnum(r.deviceType)}</CellText> },
  { key: 'position', header: tr('Position'), render: (r) => <CellText>{r.position ?? '—'}</CellText> },
  { key: 'status', header: tr('Status'), render: (r) => <CellStatus value={r.status} /> },
  { key: 'seen', header: tr('Last seen'), render: (r) => <CellMuted>{formatShortDateTime(r.lastSeenAtUtc)}</CellMuted> },
  { key: 'fw', header: tr('Firmware'), render: (r) => <CellText>{r.firmwareVersion ?? '—'}</CellText> },
];

/** Operations / Gate Activity / Devices – GET /api/v1/gate-devices. */
export const GateDevicesPage: React.FC = () => {
  const params = useListParams();
  const type = params.get('type');
  const status = params.get('status');
  const page = params.page;
  const query = useAdminQuery(() => adminOperationsApi.getGateDevices(), []);
  const lotOptions = useLotOptions();

  const filtered = useMemo(
    () => (query.data ?? []).filter((d) => (type === '' || d.deviceType === type) && (status === '' || d.status === status)),
    [query.data, type, status]
  );
  const rows = filtered.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE);
  const viewStatus = query.status === 'ready' && filtered.length === 0 ? 'empty' : query.status;

  return (
    <ListScreen
      title={tr('Gate Activity')}
      top={<SubTabs tabs={GATE_SUB_TABS} />}
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Device type')}
            value={type}
            onChange={(v) => params.set({ type: v || null })}
            options={[{ value: '', label: tr('All') }, ...DEVICE_TYPES.map((t) => ({ value: t, label: humanizeEnum(t) }))]}
          />
          <FilterPanel
            title={tr('Status')}
            value={status}
            onChange={(v) => params.set({ status: v || null })}
            options={[{ value: '', label: tr('Any') }, ...DEVICE_STATUSES.map((s) => ({ value: s, label: humanizeEnum(s) }))]}
          />
        </FilterColumn>
      }
    >
      <DataTable
        columns={deviceColumns((id) => lotOptions.byId(id)?.name)}
        rows={query.status === 'ready' ? rows : []}
        rowKey={(r) => r.id}
        placeholder={
          <QueryState
            status={viewStatus}
            error={query.error}
            onRetry={query.refetch}
            copy={{ emptyTitle: tr('No devices'), emptyMessage: tr('Gate devices registered by owners appear here.'), errorTitle: tr('Could not load devices'), service: 'GateService' }}
          />
        }
        footer={
          query.status === 'ready' &&
          filtered.length > 0 && <Pagination page={page} pageSize={DEFAULT_PAGE_SIZE} totalCount={filtered.length} onPageChange={params.setPage} />
        }
      />
    </ListScreen>
  );
};
