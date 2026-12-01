import React, { useMemo } from 'react';
import { tr } from '@/i18n';
import { useNavigate } from 'react-router-dom';
import { adminKybApi } from '@/api/adminKybApi';
import { adminLotsApi } from '@/api/adminLotsApi';
import { KybStatus, ParkingLotStatus } from '@/types/adminEnums';
import type { AdminKybApplicationSummaryDto } from '@/types/adminKyb';
import type { AdminLotOccupancyRow, AdminLotSummaryRow } from '@/types/adminLots';
import { Banner } from '../../../components/Banner';
import { FilterColumn, FilterPanel } from '../../../components/FilterColumn';
import { SearchBox, ToolbarRow, ToolbarSelect } from '../../../components/Toolbar';
import { CellLink, CellText, CellTwoLine, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { StatusIndicator } from '../../../components/StatusIndicator';
import type { StatusTone } from '../../../utils/enumLabels';
import { StateBlock } from '../../../components/StateBlock';
import { Pagination } from '../../../components/Pagination';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { DEFAULT_PAGE_SIZE, useListParams } from '../../../hooks/useListParams';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatNumber, formatPercent, formatTimeIct } from '../../../utils/format';
import {
  KYB_REJECTED,
  LOT_FLAGS,
  LOT_STATUSES,
  countBy,
  distinct,
  filterLots,
  latestKybByLot,
  withKybStatus,
  type LotListFilters,
} from './lotListFilters';
import { ListScreen, QueryIssueState } from '../../../components/PageLayout';

const BASE = '/admin/operations/parking-lots';

/** Xe đang đỗ / sức chứa: sức chứa GateService, chưa cấu hình thì dùng tổng số chỗ của bãi. */
const OccupancyCell: React.FC<{ lot: AdminLotSummaryRow; row: AdminLotOccupancyRow | undefined }> = ({ lot, row }) => {
  const parked = row?.activeSessions ?? 0;
  const capacity = row?.capacity ?? lot.totalSlots;
  return (
    <CellTwoLine
      primary={`${formatNumber(parked)} / ${formatNumber(capacity)}`}
      secondary={capacity > 0 ? tr('{0} full', formatPercent((parked / capacity) * 100)) : undefined}
    />
  );
};

const FlagsCell: React.FC<{ lot: AdminLotSummaryRow }> = ({ lot }) => (
  <span className="flex flex-col gap-0.5">
    {lot.isEmergencyStopped && <StatusIndicator tone="danger" label={tr('Emergency stopped')} />}
    {lot.instantBookingPaused && <StatusIndicator tone="warning" label={tr('Instant booking paused')} />}
  </span>
);

/** pageSize tối đa của API danh sách KYB. */
const KYB_PAGE_SIZE = 100;

const loadAllKyb = async () => {
  const items: AdminKybApplicationSummaryDto[] = [];
  for (let page = 1; ; page += 1) {
    const result = await adminKybApi.list({ page, pageSize: KYB_PAGE_SIZE });
    items.push(...result.items);
    if (result.items.length === 0 || items.length >= result.totalCount) return items;
  }
};

/** Bãi chờ duyệt đang ở bước nào của hồ sơ KYB. */
const KYB_STEP: Record<string, { label: string; tone: StatusTone }> = {
  [KybStatus.Draft]: { label: tr('No KYB yet'), tone: 'neutral' },
  [KybStatus.Submitted]: { label: tr('KYB submitted'), tone: 'info' },
  [KybStatus.UnderReview]: { label: tr('Under review'), tone: 'info' },
  [KybStatus.NeedsMoreInfo]: { label: tr('Needs more info'), tone: 'warning' },
};

const statusLabel = (status: string) => (status === KYB_REJECTED ? tr('KYB rejected') : humanizeEnum(status));

const LotStatusCell: React.FC<{ lot: AdminLotSummaryRow; kyb: Map<number, string> | null }> = ({ lot, kyb }) => {
  if (lot.status === KYB_REJECTED) return <StatusIndicator tone="danger" label={tr('KYB rejected')} />;
  if (lot.status !== ParkingLotStatus.PendingApproval || !kyb) return <StatusIndicator value={String(lot.status)} />;
  const state = kyb.get(lot.parkingLotId);
  if (!state) return <StatusIndicator tone="neutral" label={tr('No KYB yet')} />;
  const step = KYB_STEP[state];
  return step ? <StatusIndicator tone={step.tone} label={step.label} /> : <StatusIndicator value={String(lot.status)} />;
};

/**
 * Operations / Parking Lots / List (US-081): mọi bãi từ lots-summary (ParkingService) + xe đang đỗ (GateService occupancy).
 * Lọc, tìm, phân trang phía client; bộ lọc giữ trên URL. Nguồn occupancy lỗi → ẩn cột, không hiện số 0.
 */
export const ParkingLotsListPage: React.FC = () => {
  const navigate = useNavigate();
  const params = useListParams();
  const filters: LotListFilters = {
    status: params.get('status'),
    flag: params.get('flag'),
    city: params.get('city'),
    tier: params.get('tier'),
    search: params.get('q'),
  };
  const page = params.page;

  const summary = useAdminQuery(() => adminLotsApi.lotsSummary(), [], (d) => d.lots.length === 0);
  const occupancy = useAdminQuery(() => adminLotsApi.occupancy(), []);
  const kyb = useAdminQuery(() => loadAllKyb(), []);

  const kybByLot = useMemo(() => (kyb.data ? latestKybByLot(kyb.data) : null), [kyb.data]);
  const lots = useMemo(() => withKybStatus(summary.data?.lots ?? [], kybByLot ?? new Map()), [summary.data, kybByLot]);
  const kybFailed = ['error', 'forbidden', 'unavailable', 'offline'].includes(kyb.status);
  const occupancyById = useMemo(() => new Map((occupancy.data?.lots ?? []).map((r) => [r.parkingLotId, r])), [occupancy.data]);
  const occupancyFailed = ['error', 'forbidden', 'unavailable'].includes(occupancy.status);

  const filtered = filterLots(lots, filters);
  const rows = filtered.slice((page - 1) * DEFAULT_PAGE_SIZE, page * DEFAULT_PAGE_SIZE);
  const statusCounts = countBy(lots, filters, 'status', LOT_STATUSES);
  const flagCounts = countBy(lots, filters, 'flag', LOT_FLAGS.map((f) => f.value));
  const cities = distinct(lots.map((l) => l.city));
  const tiers = distinct(lots.map((l) => String(l.integrationTier)));
  const ready = summary.status === 'ready';
  const hasFilter = Object.values(filters).some((v) => v !== '');

  const columns: DataTableColumn<AdminLotSummaryRow>[] = [
    // Không cố định độ rộng cột: bảng tự chia theo nội dung. Tên bãi tối thiểu 160px để không xuống dòng từng từ;
    // màn hẹp (sidebar + cột lọc cố định, audit P1-11) thì bảng cuộn ngang bên trong.
    {
      key: 'lot',
      header: tr('Lot'),
      render: (r) => (
        <span className="inline-block min-w-[160px]">
          <CellLink to={`${BASE}/${r.parkingLotId}`}>{r.name}</CellLink>
        </span>
      ),
    },
    { key: 'area', header: tr('City / district'), render: (r) => <CellTwoLine primary={r.city} secondary={r.district ?? undefined} /> },
    ...(occupancyFailed
      ? []
      : [
          {
            key: 'occupancy',
            header: tr('Parked / capacity'),
            render: (r: AdminLotSummaryRow) =>
              occupancy.status === 'ready' ? <OccupancyCell lot={r} row={occupancyById.get(r.parkingLotId)} /> : <CellText>…</CellText>,
          },
        ]),
    { key: 'slots', header: tr('Total slots'), align: 'right', render: (r) => <CellText>{formatNumber(r.totalSlots)}</CellText> },
    { key: 'tier', header: tr('Integration'), render: (r) => <CellText>{humanizeEnum(String(r.integrationTier))}</CellText> },
    { key: 'status', header: tr('Status'), render: (r) => <LotStatusCell lot={r} kyb={kybByLot} /> },
    { key: 'flags', header: tr('Flags'), render: (r) => <FlagsCell lot={r} /> },
  ];

  const placeholder = (() => {
    switch (summary.status) {
      case 'loading':
        return <StateBlock type="loading" bare />;
      case 'empty':
        return <StateBlock type="empty" title={tr('No parking lots yet')} message={tr('Lots appear here after an owner registers them.')} bare />;
      case 'forbidden':
        return <StateBlock type="noPermission" message={tr('Only administrators can view all parking lots.')} bare />;
      case 'notFound':
      case 'offline':
      case 'sessionExpired':
        return <QueryIssueState status={summary.status} error={summary.error} onRetry={summary.refetch} bare />;
      case 'error':
      case 'unavailable':
        return (
          <StateBlock
            type="error"
            title={tr('Could not load parking lots')}
            message={summary.error?.problem ? summary.error.message : tr('The lot list could not be loaded. Try again.')}
            onRetry={summary.refetch}
            bare
          />
        );
      default:
        return filtered.length === 0 ? (
          <StateBlock type="empty" title={tr('No lots match these filters')} message={tr('Change or clear the filters to see more lots.')} bare />
        ) : null;
    }
  })();

  const lotCount = summary.data?.lots.length ?? 0;

  return (
    <ListScreen
      title={tr('Parking Lots')}
      subtitle={
        ready && summary.data
          ? tr('{0} {1} · updated {2}', formatNumber(lotCount), lotCount === 1 ? tr('lot') : tr('lots'), formatTimeIct(summary.data.asOfUtc))
          : undefined
      }
      top={
        ready && (occupancyFailed || kybFailed) ? (
          <>
            {occupancyFailed && <Banner tone="warning">{tr('Live occupancy could not be loaded, so the parked / capacity column is hidden.')}</Banner>}
            {kybFailed && <Banner tone="warning">{tr('KYB applications could not be loaded, so rejected lots still show as pending approval.')}</Banner>}
          </>
        ) : undefined
      }
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Lot status')}
            value={filters.status}
            onChange={(v) => params.set({ status: v || null })}
            options={[
              { value: '', label: tr('All'), count: ready ? filterLots(lots, filters, 'status').length : null },
              ...LOT_STATUSES.map((s) => ({ value: s, label: statusLabel(s), count: ready ? statusCounts[s] : null })),
            ]}
          />
          <FilterPanel
            title={tr('Flags')}
            value={filters.flag}
            onChange={(v) => params.set({ flag: v || null })}
            options={[
              { value: '', label: tr('Any'), count: ready ? filterLots(lots, filters, 'flag').length : null },
              ...LOT_FLAGS.map((f) => ({ value: f.value, label: f.label, count: ready ? flagCounts[f.value] : null })),
            ]}
          />
        </FilterColumn>
      }
      toolbar={
        <ToolbarRow>
          <SearchBox placeholder={tr('Search lot, city or district…')} value={filters.search} onSearch={(q) => params.set({ q: q || null })} />
          <ToolbarSelect
            label={tr('City')}
            value={filters.city}
            onChange={(v) => params.set({ city: v || null })}
            options={[{ value: '', label: tr('All') }, ...cities.map((c) => ({ value: c, label: c }))]}
          />
          <ToolbarSelect
            label={tr('Integration')}
            value={filters.tier}
            width={170}
            onChange={(v) => params.set({ tier: v || null })}
            options={[{ value: '', label: tr('All') }, ...tiers.map((t) => ({ value: t, label: humanizeEnum(t) }))]}
          />
          {hasFilter && (
            <button
              type="button"
              onClick={() => params.set({ status: null, flag: null, city: null, tier: null, q: null })}
              className="adm-type-link-default adm-tr-colors h-8 px-2 text-(--admin-brand-navy-900) hover:underline"
            >
              {tr('Clear filters')}
            </button>
          )}
        </ToolbarRow>
      }
    >
      <DataTable
        columns={columns}
        rows={ready ? rows : []}
        rowKey={(r) => r.parkingLotId}
        onRowClick={(r) => navigate(`${BASE}/${r.parkingLotId}`)}
        busy={summary.isFetching && lots.length > 0}
        placeholder={placeholder}
        footer={
          ready && filtered.length > 0 && <Pagination page={page} pageSize={DEFAULT_PAGE_SIZE} totalCount={filtered.length} onPageChange={params.setPage} />
        }
      />
    </ListScreen>
  );
};
