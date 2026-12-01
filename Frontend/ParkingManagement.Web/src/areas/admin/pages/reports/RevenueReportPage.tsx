import React from 'react';
import { tr } from '@/i18n';
import { adminCommissionApi } from '@/api/adminCommissionApi';
import type { AdminCommissionByLotDto, AdminCommissionSummaryDto } from '@/types/adminCommission';
import { AdminTitleBar } from '../../layout/AdminTitleBar';
import { KpiStrip, KpiTile } from '../../components/KpiTile';
import { Panel } from '../../components/Panel';
import { StateBlock } from '../../components/StateBlock';
import { ToolbarRow, ToolbarSelect } from '../../components/Toolbar';
import { CellLink, CellText, DataTable, type DataTableColumn } from '../../components/DataTable';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useListParams } from '../../hooks/useListParams';
import { formatNumber, formatPercent, formatTimeIct, formatVnd } from '../../utils/format';
import { displayDate } from '../finance/commission/commissionPeriod';
import { RevenueDailyChart } from './RevenueDailyChart';
import { REVENUE_PERIOD_OPTIONS, resolveRevenueRange, share } from './revenuePeriod';
import { ACTIVE_AND_SUSPENDED, useLotOptions, type LotOptionsResult } from '../../hooks/useLotOptions';
import { lotOptionLabel } from '../../components/LotPicker';
import { cityOptions, districtOptions, lotsInArea, revenueByArea, type AreaRevenueRow } from './revenueRegions';
import { QueryIssueState } from '../../components/PageLayout';

const TOP_LOTS = 10;
/** Giới hạn parkingLotIds của PaymentService. */
const MAX_FILTER_LOTS = 200;
const LOT_DETAIL = '/admin/operations/parking-lots';

const DateInput: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <label className="flex h-8 items-center gap-2 rounded-[2px] border border-(--admin-border-default) bg-(--admin-surface-card) px-2.5 focus-within:border-(--admin-brand-navy-900)">
    <span className="adm-type-body-regular-12 text-(--admin-text-secondary)">{label}</span>
    <input
      type="date"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="adm-type-body-default bg-transparent text-(--admin-text-primary) outline-none"
    />
  </label>
);

const Kpis: React.FC<{ data: AdminCommissionSummaryDto | null; loading: boolean }> = ({ data, loading }) => {
  const t = data?.totals;
  const refundShare = t ? share(t.refundedAmount, t.grossAmount) : null;
  const commissionNote =
    t && t.pendingCount > 0 ? (
      <span className="adm-type-kpi-delta text-(--admin-status-warning-text)">
        {tr('Not final · {0} {1} not calculated yet', formatNumber(t.pendingCount), t.pendingCount === 1 ? tr('payment') : tr('payments'))}
      </span>
    ) : undefined;
  return (
    <KpiStrip>
      <KpiTile
        label={tr('Gross revenue')}
        loading={loading}
        value={formatVnd(t?.grossAmount)}
        delta={t ? `${formatNumber(t.transactionCount)} ${t.transactionCount === 1 ? tr('payment') : tr('payments')}` : undefined}
      />
      <KpiTile
        label={tr('Platform commission')}
        loading={loading}
        value={formatVnd(t?.commissionAmount)}
        note={commissionNote}
        delta={t?.effectiveRate !== null && t?.effectiveRate !== undefined ? tr('{0} of net revenue', formatPercent(t.effectiveRate * 100)) : undefined}
      />
      <KpiTile
        label={tr('Refunds')}
        loading={loading}
        value={formatVnd(t?.refundedAmount)}
        delta={refundShare !== null ? tr('{0} of gross', formatPercent(refundShare)) : undefined}
      />
      <KpiTile
        label={tr('Succeeded payments')}
        loading={loading}
        value={formatNumber(t?.transactionCount)}
        delta={t ? tr('Net revenue {0}', formatVnd(t.netAmount)) : undefined}
      />
    </KpiStrip>
  );
};

const AreaTable: React.FC<{ rows: AreaRevenueRow[] }> = ({ rows }) => {
  const columns: DataTableColumn<AreaRevenueRow>[] = [
    { key: 'city', header: tr('City'), render: (r) => <CellText>{r.city}</CellText> },
    { key: 'district', header: tr('District'), render: (r) => <CellText>{r.district}</CellText> },
    { key: 'lots', header: tr('Lots'), align: 'right', render: (r) => <CellText>{formatNumber(r.lotCount)}</CellText> },
    { key: 'gross', header: tr('Gross'), align: 'right', render: (r) => <CellText>{formatVnd(r.grossAmount)}</CellText> },
    { key: 'net', header: tr('Net'), align: 'right', render: (r) => <CellText>{formatVnd(r.netAmount)}</CellText> },
    { key: 'commission', header: tr('Commission'), align: 'right', render: (r) => <CellText>{formatVnd(r.commissionAmount)}</CellText> },
    { key: 'payments', header: tr('Payments'), align: 'right', render: (r) => <CellText>{formatNumber(r.transactionCount)}</CellText> },
  ];
  return (
    <Panel title={tr('Revenue by area')} padded={false}>
      <DataTable bare rows={rows} rowKey={(r) => r.key} columns={columns} />
    </Panel>
  );
};

/** Panel ngoài Figma (An duyệt D): 10 bãi có doanh thu gộp cao nhất trong kỳ. */
const TopLots: React.FC<{ rows: AdminCommissionByLotDto[]; lots: LotOptionsResult }> = ({ rows, lots }) => {
  const lotName = (id: number) => lots.byId(id)?.name;
  const top = [...rows].sort((a, b) => b.grossAmount - a.grossAmount || a.parkingLotId - b.parkingLotId).slice(0, TOP_LOTS);
  const columns: DataTableColumn<AdminCommissionByLotDto>[] = [
    {
      key: 'lot',
      header: tr('Lot'),
      render: (r) => (
        <span className="inline-block min-w-[160px]">
          <CellLink to={`${LOT_DETAIL}/${r.parkingLotId}`}>{lotName(r.parkingLotId) ?? tr('Lot {0}', r.parkingLotId)}</CellLink>
        </span>
      ),
    },
    { key: 'gross', header: tr('Gross'), align: 'right', render: (r) => <CellText>{formatVnd(r.grossAmount)}</CellText> },
    { key: 'refunds', header: tr('Refunds'), align: 'right', render: (r) => <CellText>{formatVnd(r.refundedAmount)}</CellText> },
    { key: 'net', header: tr('Net'), align: 'right', render: (r) => <CellText>{formatVnd(r.netAmount)}</CellText> },
    {
      key: 'commission',
      header: tr('Commission'),
      align: 'right',
      render: (r) => <CellText>{r.pendingCount > 0 ? tr('{0} (not final)', formatVnd(r.commissionAmount)) : formatVnd(r.commissionAmount)}</CellText>,
    },
    { key: 'payments', header: tr('Payments'), align: 'right', render: (r) => <CellText>{formatNumber(r.transactionCount)}</CellText> },
  ];
  return (
    <Panel title={tr('Top lots by gross revenue')} padded={false}>
      <DataTable bare rows={top} rowKey={(r) => `${r.parkingLotId}-${r.ownerProfileId}`} columns={columns} />
    </Panel>
  );
};

/**
 * Reports / Revenue (P0-5, US-081): PaymentService commission-summary – 4 KPI, doanh thu gộp theo ngày (ICT), top bãi.
 * Kỳ trên URL (?period=month|prev-month|7d|custom&from=&to=). Không có nguồn cho phương thức / mục đích / so sánh kỳ trước → không hiển thị.
 */
export const RevenueReportPage: React.FC = () => {
  const params = useListParams();
  const result = resolveRevenueRange(params.get('period'), params.get('from'), params.get('to'));
  const range = result.ok ? result.range : null;
  const lots = useLotOptions(ACTIVE_AND_SUSPENDED);
  const city = params.get('city');
  const district = city ? params.get('district') : '';
  const lot = params.get('lot');
  // Lọc khu vực / bãi đổi thành danh sách mã bãi; tính cả bãi mọi trạng thái trong khu vực để không rơi doanh thu.
  const filtered = Boolean(city || lot);
  const lotIds = !filtered
    ? undefined
    : lot
      ? [Number(lot)].filter((id) => id > 0)
      : lotsInArea(lots.allLots, city, district).map((l) => l.parkingLotId).slice(0, MAX_FILTER_LOTS);
  const lotKey = lotIds?.join(',') ?? '';
  const noLots = filtered && lotKey === '';
  const query = useAdminQuery(
    range && !noLots ? () => adminCommissionApi.summary(range.fromUtc, range.toUtc, undefined, lotIds) : null,
    [range?.fromUtc, range?.toUtc, lotKey]
  );
  const data = query.status === 'ready' ? query.data : null;
  const period = result.ok ? result.range.period : result.period;

  const subtitle = data && range ? tr('{0} – {1} (ICT) · updated {2}', displayDate(range.from), displayDate(range.to), formatTimeIct(data.asOfUtc)) : undefined;

  const body = (() => {
    if (!result.ok) return <StateBlock type="empty" title={tr('Choose a valid period')} message={result.error} />;
    if (noLots) {
      return lots.query.status === 'loading' ? (
        <StateBlock type="loading" />
      ) : (
        <StateBlock type="empty" title={tr('No lots in this area')} message={tr('Pick another city, district or lot.')} />
      );
    }
    switch (query.status) {
      case 'forbidden':
        return <StateBlock type="noPermission" message={tr('Only administrators can view platform revenue.')} />;
      case 'notFound':
      case 'offline':
      case 'sessionExpired':
        return <QueryIssueState status={query.status} error={query.error} onRetry={query.refetch} />;
      case 'error':
      case 'unavailable':
        return (
          <StateBlock
            type="error"
            title={tr('Could not load revenue')}
            message={query.error?.problem ? query.error.message : tr('The revenue report could not be loaded. Try again.')}
            onRetry={query.refetch}
          />
        );
      default:
        return (
          <>
            <Kpis data={data} loading={query.status === 'loading'} />
            <Panel title={tr('Gross revenue by day')}>
              {query.status === 'loading' || !data ? (
                <StateBlock type="loading" bare />
              ) : data.totals.transactionCount === 0 ? (
                <StateBlock type="empty" bare title={tr('No payments in this period')} message={tr('Pick another period to see revenue.')} />
              ) : (
                <RevenueDailyChart days={data.series} />
              )}
            </Panel>
            {data && data.byLot.length > 0 && <AreaTable rows={revenueByArea(data.byLot, lots.allLots)} />}
            {data && data.byLot.length > 0 && <TopLots rows={data.byLot} lots={lots} />}
          </>
        );
    }
  })();

  return (
    <>
      <AdminTitleBar title={tr('Revenue')} subtitle={subtitle} />
      <ToolbarRow>
        <ToolbarSelect
          label={tr('Period')}
          value={period}
          width={200}
          options={REVENUE_PERIOD_OPTIONS}
          onChange={(v) =>
            params.set(
              v === 'custom'
                ? { period: v, from: range?.from ?? null, to: range?.to ?? null }
                : { period: v === 'month' ? null : v, from: null, to: null }
            )
          }
        />
        <ToolbarSelect
          label={tr('City')}
          value={city}
          width={220}
          options={[{ value: '', label: tr('All cities') }, ...cityOptions(lots.allLots)]}
          onChange={(v) => params.set({ city: v || null, district: null, lot: null })}
        />
        <ToolbarSelect
          label={tr('District')}
          value={district}
          width={200}
          disabled={!city}
          options={[{ value: '', label: tr('All districts') }, ...(city ? districtOptions(lots.allLots, city) : [])]}
          onChange={(v) => params.set({ district: v || null, lot: null })}
        />
        <ToolbarSelect
          label={tr('Lot')}
          value={lot}
          width={260}
          options={[
            { value: '', label: tr('All lots') },
            ...lotsInArea(lots.lots, city, district).map((l) => ({ value: String(l.parkingLotId), label: lotOptionLabel(l) })),
          ]}
          onChange={(v) => params.set({ lot: v || null })}
        />
        {period === 'custom' && (
          <>
            <DateInput label={tr('From')} value={params.get('from')} onChange={(v) => params.set({ from: v || null })} />
            <DateInput label={tr('To')} value={params.get('to')} onChange={(v) => params.set({ to: v || null })} />
          </>
        )}
      </ToolbarRow>
      {body}
    </>
  );
};
