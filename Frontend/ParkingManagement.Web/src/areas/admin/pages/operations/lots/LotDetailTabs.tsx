import React from 'react';
import { tr } from '@/i18n';
import { Link } from 'react-router-dom';
import { adminLotsApi } from '@/api/adminLotsApi';
import { adminOperationsApi } from '@/api/adminOperationsApi';
import type { AdminApiError } from '@/api/adminClientApi';
import type { AdminQueryStatus } from '@/types/adminCommon';
import type { RateCardDto } from '@/types/adminLots';
import { Panel } from '../../../components/Panel';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { StateBlock } from '../../../components/StateBlock';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { CellMuted, CellText, CellTwoLine, DataTable } from '../../../components/DataTable';
import { humanizeEnum } from '../../../utils/enumLabels';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { formatDate, formatDateTimeIct, formatNumber, formatVnd } from '../../../utils/format';
import { CLOSURE_LABEL, band, hoursText, mondayFirst, multiplier, sortClosures } from './lotDetailFormat';
import { DetailColumns, QueryIssueState } from '../../../components/PageLayout';

/**
 * Operations / Parking Lots / Detail – 4 sub-tab chỉ đọc (P0-4, US-081): Capacity, Hours & Closures, Amenities & Photos, Pricing.
 * Dữ liệu do chủ bãi cấu hình; admin chỉ xem. Tách file riêng để ParkingLotDetailPage (đang được US-069 sửa) thay đổi tối thiểu.
 */

interface TabStateProps {
  status: AdminQueryStatus;
  error: AdminApiError | null;
  onRetry: () => void;
  emptyTitle: string;
  emptyMessage: string;
  errorTitle: string;
  /** Nút / liên kết dưới thông báo "rỗng". */
  emptyAction?: React.ReactNode;
}

/** Trạng thái chung của một tab: loading / empty / không có quyền / lỗi (hiện nguyên văn ProblemDetails của server). */
const TabState: React.FC<TabStateProps> = ({ status, error, onRetry, emptyTitle, emptyMessage, errorTitle, emptyAction }) => {
  switch (status) {
    case 'loading':
      return <StateBlock type="loading" />;
    case 'empty':
      return <StateBlock type="empty" title={emptyTitle} message={emptyMessage} action={emptyAction} />;
    case 'forbidden':
      return <StateBlock type="noPermission" message={tr('Only administrators can view this lot\'s settings.')} />;
    case 'notFound':
    case 'offline':
    case 'sessionExpired':
      return <QueryIssueState status={status} error={error} onRetry={onRetry} />;
    case 'error':
    case 'unavailable':
      return (
        <StateBlock
          type="error"
          title={errorTitle}
          message={error?.problem ? error.message : tr('This information could not be loaded. Try again.')}
          onRetry={onRetry}
        />
      );
    default:
      return null;
  }
};

// ===== Layout =====
// Sơ đồ 2D / 3D và trình thiết kế nằm ở ./layout.
export { LayoutTab } from './layout/LotLayoutTab';

// ===== Capacity =====

/**
 * Số ô theo sơ đồ (ParkingService hierarchy) – có ngay cả khi cổng chưa cấu hình sức chứa. Không đọc
 * /parking-lots/{id}/capacity-config: endpoint đó tự tạo cấu hình mặc định khi đọc.
 */
const LayoutSlots: React.FC<{ lotId: number }> = ({ lotId }) => {
  const tree = useAdminQuery(() => adminOperationsApi.getParkingLotHierarchy(lotId), [lotId]);
  const slots = (tree.data?.zones ?? []).flatMap((zone) => zone.floors.flatMap((floor) => floor.slots));
  const active = slots.filter((s) => s.isActive);
  if (tree.status !== 'ready') return null;
  return (
    <Panel title={tr('From the layout')}>
      <DetailList>
        <DetailRow label={tr('Slots drawn')}>{formatNumber(slots.length)}</DetailRow>
        <DetailRow label={tr('Active slots')}>{formatNumber(active.length)}</DetailRow>
        <DetailRow label={tr('Free right now')}>{formatNumber(active.filter((s) => s.state === 'Available').length)}</DetailRow>
      </DetailList>
    </Panel>
  );
};

/** Sức chứa vận hành tại cổng (GateService, chỉ đọc) + số xe đang đỗ. */
export const CapacityTab: React.FC<{ lotId: number }> = ({ lotId }) => {
  const query = useAdminQuery(() => adminLotsApi.capacity(lotId), [lotId], (d) => !d.configured);
  const c = query.data;
  if (query.status !== 'ready' || !c) {
    const state = (
      <TabState
        status={query.status}
        error={query.error}
        onRetry={query.refetch}
        emptyTitle={tr('Gate capacity is not set up')}
        emptyMessage={tr('Until an administrator sets it, the gate has no limit on how many vehicles this lot takes.')}
        errorTitle={tr('Could not load capacity')}
        emptyAction={
          <Link to={`/admin/operations/capacity-config?lotId=${lotId}`} className="adm-type-link-default text-(--admin-brand-navy-900) underline">
            {tr('Set capacity')}
          </Link>
        }
      />
    );
    return query.status === 'empty' ? (
      <div className="flex flex-col gap-4">
        {state}
        <LayoutSlots lotId={lotId} />
      </div>
    ) : (
      state
    );
  }
  return (
    <DetailColumns
      main={
        <Panel title={tr('Gate capacity')}>
          <DetailList>
            <DetailRow label={tr('Total capacity')}>{formatNumber(c.capacity)}</DetailRow>
            <DetailRow label={tr('Kept for walk-in')}>{formatNumber(c.transientBuffer)}</DetailRow>
            <DetailRow label={tr('Kept for subscribers')}>{formatNumber(c.subscriberQuota)}</DetailRow>
            <DetailRow label={tr('Active subscribers')}>{formatNumber(c.activeSubscribers)}</DetailRow>
            {c.updatedAtUtc && <DetailRow label={tr('Last changed')}>{formatDateTimeIct(c.updatedAtUtc)}</DetailRow>}
          </DetailList>
        </Panel>
      }
      side={
        <Panel title={tr('Right now')}>
          <DetailList>
            <DetailRow label={tr('Parked')}>{tr('{0} of {1}', formatNumber(c.totalParked), formatNumber(c.capacity))}</DetailRow>
            <DetailRow label={tr('Walk-in parked')}>{formatNumber(c.transientParked)}</DetailRow>
            <DetailRow label={tr('Subscribers parked')}>{formatNumber(c.subscriberParked)}</DetailRow>
            <DetailRow label={tr('Free for walk-in')}>{formatNumber(c.availableForTransient)}</DetailRow>
            <DetailRow label={tr('Free for subscribers')}>{formatNumber(c.availableForSubscriber)}</DetailRow>
          </DetailList>
        </Panel>
      }
    />
  );
};

// ===== Hours & Closures =====

const WeekHours: React.FC<{ lotId: number }> = ({ lotId }) => {
  const query = useAdminQuery(() => adminLotsApi.operatingHours(lotId), [lotId], (d) => d.schedule.length === 0);
  const week = query.data;
  if (query.status !== 'ready' || !week) {
    return (
      <TabState
        status={query.status}
        error={query.error}
        onRetry={query.refetch}
        emptyTitle={tr('No opening hours')}
        emptyMessage={tr('The owner has not set opening hours for this lot.')}
        errorTitle={tr('Could not load opening hours')}
      />
    );
  }
  const range = week.weekStartDate && week.weekEndDate ? tr('Week of {0} – {1}', formatDate(week.weekStartDate), formatDate(week.weekEndDate)) : undefined;
  return (
    <Panel title={tr('Opening hours this week')} description={range} padded={false}>
      <DataTable
        bare
        animateRows={false}
        rows={[...week.schedule].sort((a, b) => mondayFirst(a.dayOfWeekNumber) - mondayFirst(b.dayOfWeekNumber))}
        rowKey={(d) => d.dayOfWeek}
        columns={[
          { key: 'day', header: tr('Day'), width: 140, render: (d) => <CellText>{humanizeEnum(d.dayOfWeek)}</CellText> },
          { key: 'hours', header: tr('Hours'), render: (d) => <CellText>{hoursText(d)}</CellText> },
          {
            key: 'note',
            header: tr('Note'),
            render: (d) => (d.isOverride ? <CellTwoLine primary={tr('Changed for this week')} secondary={d.reason ?? undefined} /> : null),
          },
        ]}
      />
    </Panel>
  );
};

const Closures: React.FC<{ lotId: number }> = ({ lotId }) => {
  const query = useAdminQuery(() => adminLotsApi.closures(lotId), [lotId], (d) => d.length === 0);
  if (query.status !== 'ready' || !query.data) {
    return (
      <Panel title={tr('Closures')}>
        <TabState
          status={query.status}
          error={query.error}
          onRetry={query.refetch}
          emptyTitle={tr('No closures')}
          emptyMessage={tr('The owner has not closed this lot or any part of it.')}
          errorTitle={tr('Could not load closures')}
        />
      </Panel>
    );
  }
  return (
    <Panel title={tr('Closures')} padded={false}>
      <DataTable
        bare
        rows={sortClosures(query.data)}
        rowKey={(c) => c.id}
        columns={[
          { key: 'target', header: tr('Closed area'), render: (c) => <CellTwoLine primary={c.targetName} secondary={humanizeEnum(c.targetType)} /> },
          { key: 'from', header: tr('From'), width: 150, render: (c) => <CellMuted>{formatDateTimeIct(c.startsAtUtc)}</CellMuted> },
          {
            key: 'to',
            header: tr('To'),
            width: 150,
            render: (c) => <CellMuted>{c.endsAtUtc ? formatDateTimeIct(c.endsAtUtc) : tr('Until reopened')}</CellMuted>,
          },
          { key: 'reason', header: tr('Reason'), render: (c) => <CellTwoLine primary={c.reason} secondary={c.isEmergency ? tr('Emergency') : undefined} /> },
          {
            key: 'slots',
            header: tr('Slots'),
            width: 70,
            align: 'right',
            render: (c) => <CellText>{formatNumber(c.affectedSlotsCount)}</CellText>,
          },
          {
            key: 'status',
            header: tr('Status'),
            width: 110,
            render: (c) => {
              const s = CLOSURE_LABEL[c.status];
              return <StatusIndicator value={c.status} label={s?.label} tone={s?.tone ?? 'neutral'} />;
            },
          },
        ]}
      />
    </Panel>
  );
};

/** Giờ mở cửa tuần hiện tại + lịch đóng cửa (ParkingService). */
export const HoursTab: React.FC<{ lotId: number }> = ({ lotId }) => (
  <div className="flex flex-col gap-4">
    <WeekHours lotId={lotId} />
    <Closures lotId={lotId} />
  </div>
);

// ===== Amenities & Photos =====

/** Ảnh bãi; URL không tải được (vd. seed trỏ tới /uploads/… không có máy chủ – audit §7.7) → khung ghi rõ thay vì ô trắng. */
const PhotoTile: React.FC<{ url: string; alt: string }> = ({ url, alt }) => {
  const [failed, setFailed] = React.useState(false);
  const frame = 'aspect-[4/3] w-full border border-(--admin-border-default)';
  return failed ? (
    <div role="img" aria-label={alt} className={`${frame} flex items-center justify-center bg-(--admin-surface-page)`}>
      <span className="adm-type-body-small text-(--admin-text-secondary)">{tr('Photo unavailable')}</span>
    </div>
  ) : (
    <img src={url} alt={alt} loading="lazy" onError={() => setFailed(true)} className={`${frame} object-cover`} />
  );
};

/** Tiện ích và ảnh do chủ bãi đăng (ParkingService attributes). */
export const AmenitiesTab: React.FC<{ lotId: number }> = ({ lotId }) => {
  const query = useAdminQuery(() => adminLotsApi.attributes(lotId), [lotId]);
  const a = query.data;
  if (query.status !== 'ready' || !a) {
    return (
      <TabState
        status={query.status}
        error={query.error}
        onRetry={query.refetch}
        emptyTitle=""
        emptyMessage=""
        errorTitle={tr('Could not load amenities and photos')}
      />
    );
  }
  const photos = [...a.photos].sort((x, y) => Number(y.isCover) - Number(x.isCover) || x.sortOrder - y.sortOrder);
  return (
    <div className="flex flex-col gap-4">
      <Panel title={tr('Amenities')}>
        {a.amenities.length === 0 ? (
          <StateBlock type="empty" bare title={tr('No amenities listed')} message={tr('The owner has not listed any amenities for this lot.')} />
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {a.amenities.map((m) => (
              <li key={m.id} className="flex flex-col">
                <span className="adm-type-body-strong text-(--admin-text-primary)">{m.name}</span>
                {m.note && <span className="adm-type-body-small text-(--admin-text-secondary)">{m.note}</span>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title={tr('Photos')}>
        {photos.length === 0 ? (
          <StateBlock type="empty" bare title={tr('No photos')} message={tr('The owner has not uploaded photos of this lot.')} />
        ) : (
          <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3 p-0">
            {photos.map((p) => (
              <li key={p.id} className="flex flex-col gap-1">
                <PhotoTile url={p.url} alt={p.caption ?? tr('{0} photo', a.name)} />
                <span className="adm-type-body-small text-(--admin-text-secondary)">
                  {[p.isCover ? tr('Cover photo') : null, p.caption].filter(Boolean).join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
};

// ===== Pricing =====

const RateCardPanel: React.FC<{ card: RateCardDto }> = ({ card }) => {
  const period = tr('{0} · from {1}{2}', card.isActive ? tr('Active') : tr('Inactive'), formatDate(card.effectiveFromUtc), card.effectiveToUtc ? tr(' to {0}', formatDate(card.effectiveToUtc)) : '');
  const rules = [...card.rules].sort((a, b) => a.vehicleType.localeCompare(b.vehicleType) || a.sortOrder - b.sortOrder || a.fromMinute - b.fromMinute);
  return (
    <Panel title={card.name} description={period} padded={false}>
      <div className="px-3 py-3">
        <DetailList>
          <DetailRow label={tr('Weekend')}>{multiplier(card.weekendMultiplier)}</DetailRow>
          <DetailRow label={tr('Holiday')}>{multiplier(card.holidayMultiplier)}</DetailRow>
          <DetailRow label={tr('Oversized vehicle')}>{multiplier(card.oversizedMultiplier)}</DetailRow>
          <DetailRow label={tr('Overstay')}>{multiplier(card.overstayMultiplier)}</DetailRow>
          <DetailRow label={tr('Overnight surcharge')}>{formatVnd(card.overnightSurcharge)}</DetailRow>
          <DetailRow label={tr('Daily cap')}>{card.maxDailyAmount === null ? tr('No cap') : formatVnd(card.maxDailyAmount)}</DetailRow>
        </DetailList>
      </div>
      {rules.length > 0 && (
        <DataTable
          bare
          animateRows={false}
          rows={rules}
          rowKey={(r) => r.id}
          columns={[
            { key: 'vehicle', header: tr('Vehicle'), width: 140, render: (r) => <CellText>{humanizeEnum(r.vehicleType)}</CellText> },
            { key: 'band', header: tr('Time band'), render: (r) => <CellText>{band(r.fromMinute, r.toMinute)}</CellText> },
            { key: 'block', header: tr('Charged per'), width: 120, render: (r) => <CellText>{tr('{0} min', formatNumber(r.blockMinutes))}</CellText> },
            { key: 'price', header: tr('Price'), width: 120, align: 'right', render: (r) => <CellText>{formatVnd(r.pricePerBlock)}</CellText> },
          ]}
        />
      )}
    </Panel>
  );
};

/** Bảng giá của bãi (PaymentService): bảng đang áp dụng trước. */
export const PricingTab: React.FC<{ lotId: number }> = ({ lotId }) => {
  const query = useAdminQuery(() => adminLotsApi.rateCards(lotId), [lotId], (d) => d.length === 0);
  if (query.status !== 'ready' || !query.data) {
    return (
      <TabState
        status={query.status}
        error={query.error}
        onRetry={query.refetch}
        emptyTitle={tr('No price list yet')}
        emptyMessage={tr('The owner has not published prices for this lot.')}
        errorTitle={tr('Could not load prices')}
      />
    );
  }
  const cards = [...query.data].sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.effectiveFromUtc.localeCompare(a.effectiveFromUtc));
  return (
    <div className="flex flex-col gap-4">
      {cards.map((card) => (
        <RateCardPanel key={card.id} card={card} />
      ))}
    </div>
  );
};
