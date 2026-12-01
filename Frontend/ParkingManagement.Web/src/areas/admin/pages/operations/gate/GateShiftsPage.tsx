import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminOperationsApi } from '@/api/adminOperationsApi';
import { adminUsersApi } from '@/api/adminUsersApi';
import type { ShiftStatus, ShiftView } from '@/api/shiftApi';
import { lotOptionLabel } from '../../../components/LotPicker';
import { usePersonNames } from '../../../hooks/usePersonNames';
import { ListScreen, QueryState } from '../../../components/PageLayout';
import { ToolbarRow, ToolbarSelect } from '../../../components/Toolbar';
import { SubTabs } from '../../../components/SubTabs';
import { CellAmount, CellMuted, CellText, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { Pagination } from '../../../components/Pagination';
import { KpiStrip, KpiTile } from '../../../components/KpiTile';
import { Banner } from '../../../components/Banner';
import { AdminButton } from '../../../components/AdminButton';
import { AdminDrawer } from '../../../components/AdminDrawer';
import { DetailRow } from '../../../components/DetailRow';
import { LifecycleDialog } from '../../../components/LifecycleDialog';
import { StateBlock } from '../../../components/StateBlock';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { ACTIVE_AND_SUSPENDED, useLotOptions } from '../../../hooks/useLotOptions';
import { DEFAULT_PAGE_SIZE, useListParams } from '../../../hooks/useListParams';
import { formatDate, formatDateTime, formatVnd } from '../../../utils/format';
import { GATE_SUB_TABS } from './gateTabs';

const STATUS_LABEL: Record<ShiftStatus, string> = {
  Scheduled: tr('Scheduled'),
  Open: tr('Active'),
  HandoverPending: tr('Handover pending'),
  Completed: tr('Completed'),
  Missed: tr('Missed'),
  AutoClosed: tr('Auto-closed'),
};
const STATUSES = Object.keys(STATUS_LABEL) as ShiftStatus[];
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hour12: false });
const range = (s: ShiftView) => `${timeFmt.format(new Date(s.scheduledStartUtc))}–${timeFmt.format(new Date(s.scheduledEndUtc))}`;
/** Giá trị chưa có hiện "Pending" / "—", không hiện 0. */
const cash = (s: ShiftView) => (s.cashSystem !== null ? formatVnd(s.cashSystem) : s.endedAtUtc ? tr('Pending') : '—');
const difference = (s: ShiftView) => (s.discrepancyStatus ?? (s.status === 'AutoClosed' && s.cashCounted === null ? tr('Not counted') : '—'));

/** Operations / Gate Activity / Shifts (Figma Staff & Shifts / Admin 01–06) – chỉ xem; thao tác duy nhất là đình chỉ tài khoản nhân viên. */
export const GateShiftsPage: React.FC = () => {
  const params = useListParams();
  const lotParam = params.get('lot');
  const statusParam = params.get('status') as ShiftStatus;
  const status = STATUSES.includes(statusParam) ? statusParam : undefined;
  const from = params.get('from');
  const to = params.get('to');
  const page = params.page;
  const [selected, setSelected] = useState<ShiftView | null>(null);

  // Ngày theo giờ Việt Nam; "to" tính trọn ngày.
  const filter = {
    parkingLotId: Number(lotParam) || undefined,
    fromUtc: from ? new Date(`${from}T00:00:00+07:00`).toISOString() : undefined,
    toUtc: to ? new Date(Date.parse(`${to}T00:00:00+07:00`) + 86_400_000).toISOString() : undefined,
  };
  const key = [lotParam, status, from, to, page];
  const query = useAdminQuery(() => adminOperationsApi.getShifts({ ...filter, status, page, pageSize: DEFAULT_PAGE_SIZE }), key, (d) => d.items.length === 0);
  const totals = useAdminQuery(
    () => Promise.all((['Open', 'Missed'] as const).map((s) => adminOperationsApi.getShifts({ ...filter, status: s, page: 1, pageSize: 1 }).then((r) => r.total))),
    [lotParam, from, to]
  );
  const userName = usePersonNames(query.data?.items.map((s) => s.staffUserId) ?? []);
  const lots = useLotOptions(ACTIVE_AND_SUSPENDED);
  const lotName = (id: number) => lots.byId(id)?.name ?? tr('Lot {0}', id);

  const columns: DataTableColumn<ShiftView>[] = [
    { key: 'shift', header: tr('Shift / date'), render: (s) => (<span><CellText>{range(s)}</CellText><br /><CellMuted>{formatDate(s.scheduledStartUtc)}</CellMuted></span>) },
    { key: 'lot', header: tr('Parking lot'), render: (s) => <CellText>{lotName(s.parkingLotId)}</CellText> },
    { key: 'staff', header: tr('Staff'), render: (s) => <CellText>{userName(s.staffUserId)}</CellText> },
    { key: 'status', header: tr('Status'), render: (s) => <CellText>{STATUS_LABEL[s.status]}</CellText> },
    { key: 'cash', header: tr('Cash system'), render: (s) => <CellAmount>{cash(s)}</CellAmount> },
    { key: 'diff', header: tr('Discrepancy'), render: (s) => <CellText>{difference(s)}</CellText> },
    { key: 'flag', header: tr('Flag'), render: (s) => <CellText>{s.isFlagged ? tr('Flagged') : '—'}</CellText> },
    { key: 'actions', header: tr('Actions'), render: (s) => <AdminButton variant="ghost" onClick={() => setSelected(s)}>{tr('Details')}</AdminButton> },
  ];

  const dateInput = (label: string, name: 'from' | 'to', value: string) => (
    <label className="adm-type-body-default flex h-8 items-center gap-2 rounded-[2px] border border-(--admin-border-default) bg-(--admin-surface-card) px-2.5 text-(--admin-text-secondary)">
      {label}
      <input type="date" value={value} onChange={(e) => params.set({ [name]: e.target.value || null })} className="bg-transparent text-(--admin-text-primary) outline-none" />
    </label>
  );

  return (
    <ListScreen
      title={tr('Gate Activity')}
      subtitle={tr('All times in Vietnam time (UTC+7)')}
      top={
        <>
          <SubTabs tabs={GATE_SUB_TABS} />
          <Banner>{tr('View and suspend only. Scheduling, gate operations and cash reconciliation remain with the owner and gate operator.')}</Banner>
        </>
      }
      toolbar={
        <ToolbarRow>
          <ToolbarSelect label={tr('Lot')} value={lotParam} width={260} onChange={(v) => params.set({ lot: v || null })}
            options={[{ value: '', label: tr('All parking lots') }, ...lots.lots.map((l) => ({ value: String(l.parkingLotId), label: lotOptionLabel(l) }))]} />
          <ToolbarSelect label={tr('Status')} value={status ?? ''} width={200} onChange={(v) => params.set({ status: v || null })}
            options={[{ value: '', label: tr('All statuses') }, ...STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))]} />
          {dateInput(tr('From'), 'from', from)}
          {dateInput(tr('To'), 'to', to)}
        </ToolbarRow>
      }
    >
      <KpiStrip>
        {([tr('Active shifts'), tr('Missed shifts')] as const).map((label, i) => (
          <KpiTile key={label} label={label} loading={totals.status === 'loading'} value={totals.data ? String(totals.data[i]) : '—'} muted={!totals.data} />
        ))}
      </KpiStrip>
      <DataTable
        columns={columns}
        rows={query.status === 'ready' ? query.data!.items : []}
        rowKey={(s) => s.id}
        placeholder={
          <QueryState status={query.status} error={query.error} onRetry={query.refetch}
            copy={{ emptyTitle: tr('No matching shifts'), emptyMessage: tr('Try another lot, status or date range.'), errorTitle: tr('Unable to load shifts'), service: 'GateService' }} />
        }
        footer={query.status === 'ready' && <Pagination page={page} pageSize={DEFAULT_PAGE_SIZE} totalCount={query.data!.total} onPageChange={params.setPage} />}
      />
      {selected && (
        <ShiftDrawer shift={selected} lotName={lotName(selected.parkingLotId)} staffName={userName(selected.staffUserId)}
          onClose={() => setSelected(null)} onSuspended={() => { setSelected(null); query.refetch(); totals.refetch(); }} />
      )}
    </ListScreen>
  );
};

const ShiftDrawer: React.FC<{ shift: ShiftView; lotName: string; staffName: string; onClose: () => void; onSuspended: () => void }> =
  ({ shift, lotName, staffName, onClose, onSuspended }) => {
    const toast = useAdminToast();
    const [suspending, setSuspending] = useState(false);
    const summary = useAdminQuery(() => adminOperationsApi.getShiftSummary(shift.id), [shift.id]);
    const user = useAdminQuery(() => adminUsersApi.getById(shift.staffUserId), [shift.staffUserId]);
    const data = summary.data;
    // Chủ bãi tự trực được khóa ở màn Users (khóa chủ bãi), không đình chỉ tại đây.
    const isStaff = !!user.data?.roles.includes('Staff') && !user.data.roles.includes('LotOwner');

    return (
      <AdminDrawer open title={tr('Shift details')} description={`${staffName} · ${lotName}`} onClose={onClose}>
        <div>
          <DetailRow label={tr('Scheduled / actual start')}>{`${range(shift)} / ${shift.startedAtUtc ? formatDateTime(shift.startedAtUtc) : '—'}`}</DetailRow>
          <DetailRow label={tr('Ended')}>{formatDateTime(shift.endedAtUtc)}</DetailRow>
          <DetailRow label={tr('Status / flag')}>{`${STATUS_LABEL[shift.status]} / ${shift.isFlagged ? tr('Flagged') : tr('Not flagged')}`}</DetailRow>
          <DetailRow label={tr('Closed reason')}>{shift.closedReason ?? '—'}</DetailRow>
          <DetailRow label={tr('Cash system / counted')}>{`${cash(shift)} / ${shift.cashCounted === null ? tr('Not submitted') : formatVnd(shift.cashCounted)}`}</DetailRow>
          <DetailRow label={tr('Cash received')}>{shift.cashReceived === null ? '—' : formatVnd(shift.cashReceived)}</DetailRow>
          <DetailRow label={tr('Discrepancy')}>{difference(shift)}</DetailRow>
          {data && (
            <>
              <DetailRow label={tr('Entries / exits')}>{`${data.entries} / ${data.exits}`}</DetailRow>
              <DetailRow label={tr('Vehicles in lot')}>{data.vehiclesInLot}</DetailRow>
              <DetailRow label={tr('Exceptions / PMS pending')}>{`${data.exceptions} / ${data.pmsPending}`}</DetailRow>
              <DetailRow label={tr('Manual opens / no-show cancels')}>{`${data.manualBarrierOpens} / ${data.noShowCancels}`}</DetailRow>
            </>
          )}
          <DetailRow label={tr('Account status')}>{user.data?.status ?? '—'}</DetailRow>
        </div>
        {summary.status === 'loading' && <StateBlock type="loading" bare />}
        {summary.error && <Banner tone="danger">{tr('Shift totals could not be loaded:')}{' '}{summary.error.message}</Banner>}
        <Banner>{tr('This is a read-only view. Suspending the account closes the open shift and blocks gate actions on every assignment.')}</Banner>
        {isStaff && (
          <div>
            <AdminButton variant="destructive" disabled={user.data?.status !== 'Active'} onClick={() => setSuspending(true)}>{tr('Suspend staff')}</AdminButton>
          </div>
        )}
        <LifecycleDialog
          open={suspending}
          title={tr('Suspend staff account?')}
          description={tr('{0} · Account-level suspension', staffName)}
          confirmLabel={tr('Suspend account')}
          destructive
          reasonLabel={tr('Reason for suspension')}
          onClose={() => setSuspending(false)}
          onSubmit={async (reason) => {
            await adminUsersApi.suspendUser(shift.staffUserId, { reason, lockedUntilUtc: null, rowVersion: user.data?.rowVersion });
            toast.show({ type: 'success', title: tr('Staff suspended'), message: tr('The open shift is closed automatically within a few seconds.') });
            onSuspended();
          }}
        >
          <Banner tone="danger">{tr('The current shift will be closed automatically. The owner will review outstanding cash totals.')}</Banner>
        </LifecycleDialog>
      </AdminDrawer>
    );
  };
