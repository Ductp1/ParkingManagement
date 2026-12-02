import React, { useState } from 'react';
import { tr } from '@/i18n';
import { useOwnerOptions } from '../../../hooks/useOwnerOptions';
import { useOwnerNames } from '../../../hooks/useOwnerNames';
import { usePersonNames } from '../../../hooks/usePersonNames';
import { adminSettlementsApi } from '@/api/adminSettlementsApi';
import type { FinancialAdjustmentDto, FinancialAdjustmentStatus } from '@/types/adminSettlements';
import { ActionDialog } from '../../../components/ActionDialog';
import { AdminButton } from '../../../components/AdminButton';
import { AdminDialog } from '../../../components/AdminDialog';
import { Banner } from '../../../components/Banner';
import { CellLink, CellMuted, CellTwoLine, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { FilterColumn, FilterPanel } from '../../../components/FilterColumn';
import { SelectField, TextAreaField, TextField } from '../../../components/FormFields';
import { ListScreen, QueryState } from '../../../components/PageLayout';
import { Pagination } from '../../../components/Pagination';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { SearchBox, ToolbarRow, ToolbarSelect } from '../../../components/Toolbar';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { DEFAULT_PAGE_SIZE, useListParams } from '../../../hooks/useListParams';
import { EMPTY, formatDateTimeIct, formatNumber, formatVnd } from '../../../utils/format';
import { Money } from './SettlementCells';
import { actionError, formatSignedVnd, ownerLabel, ownerLink, SETTLEMENTS_PATH } from './settlementFormat';
import { useOwnerAccounts } from './useOwnerAccounts';

const STATUSES: FinancialAdjustmentStatus[] = ['PendingApproval', 'Approved', 'Rejected'];
const isStatus = (value: string): value is FinancialAdjustmentStatus => (STATUSES as string[]).includes(value);
const positiveInt = (value: string): number | null => (/^\d+$/.test(value.trim()) && Number(value) > 0 ? Number(value) : null);

const SOURCE_LABEL: Record<string, string> = { Manual: tr('Manual'), CompensationVoucher: tr('Compensation voucher'), Sanction: tr('SLA sanction') };

/** Giá trị nhập ban đầu khi đảo một bút toán đã duyệt. */
interface CreatePrefill {
  ownerProfileId: number;
  amount: number;
  reverses: FinancialAdjustmentDto;
}

/**
 * Tạo bút toán: chủ bãi (Id + tên tra từ AdminService), số tiền ± (≠ 0, số nguyên VND), lý do bắt buộc, chế tài tùy chọn.
 * Chỉ thêm – không sửa / xóa được; tạo xong chờ một Admin khác duyệt.
 */
export const CreateAdjustmentDialog: React.FC<{
  prefill: CreatePrefill | null;
  onClose: () => void;
  onDone: (created: FinancialAdjustmentDto) => void;
}> = ({ prefill, onClose, onDone }) => {
  const [owner, setOwner] = useState(prefill ? String(prefill.ownerProfileId) : '');
  const [amount, setAmount] = useState(prefill ? String(prefill.amount) : '');
  const [reason, setReason] = useState(prefill ? tr('Reversal of "{0}": ', prefill.reverses.reason).slice(0, 200) : '');
  const [sanction, setSanction] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const ownerId = positiveInt(owner);
  const owners = useOwnerOptions();
  const prefillName = useOwnerNames([prefill?.ownerProfileId]);
  // Chủ bãi đã chọn sẵn (đảo bút toán) hoặc không có trong danh sách vẫn phải hiện được.
  const ownerChoices = [
    ...(owners.data ?? []).map((o) => ({ value: String(o.ownerProfileId), label: o.label })),
    ...(prefill && !(owners.data ?? []).some((o) => o.ownerProfileId === prefill.ownerProfileId)
      ? [{ value: String(prefill.ownerProfileId), label: prefillName(prefill.ownerProfileId) }]
      : []),
  ];
  const amountValue = Number(amount);
  const errors = {
    owner: ownerId === null ? tr('Choose a lot owner.') : null,
    amount:
      amount.trim() === '' || !Number.isFinite(amountValue)
        ? tr('Enter an amount.')
        : amountValue === 0
          ? tr('Amount must not be 0.')
          : !Number.isInteger(amountValue)
            ? tr('Amount must be whole VND.')
            : Math.abs(amountValue) > 10_000_000_000
              ? tr('Amount exceeds 10 billion VND.')
              : null,
    reason: reason.trim() === '' ? tr('A reason is required.') : reason.trim().length > 500 ? tr('Max 500 characters.') : null,
    sanction: sanction.trim() !== '' && positiveInt(sanction) === null ? tr('Sanction ID must be a positive whole number.') : null,
  };
  const invalid = Object.values(errors).some((e) => e !== null);

  const confirm = async () => {
    setSubmitted(true);
    if (invalid || ownerId === null) return;
    setSubmitting(true);
    setApiError(null);
    try {
      onDone(
        await adminSettlementsApi.createAdjustment({
          ownerProfileId: ownerId,
          amount: amountValue,
          reason: reason.trim(),
          sanctionId: positiveInt(sanction),
          reversesAdjustmentId: prefill?.reverses.id ?? null,
        })
      );
    } catch (err: unknown) {
      setApiError(actionError(err).message);
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open
      title={prefill ? tr('Reverse adjustment') : tr('Create adjustment')}
      description={tr('Adds a financial adjustment. Positive = credit to the owner, negative = debit. Applied to the owner\'s next Draft settlement after approval.')}
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel={tr('Create adjustment')}
      submitting={submitting}
      error={apiError}
      footerNote={tr('Needs approval by a different admin.')}
    >
      <Banner tone="warning">{tr('Adjustments cannot be edited or deleted. To correct one, create an opposite (reversing) adjustment.')}</Banner>
      <SelectField
        label={tr('Lot owner')}
        required
        value={owner}
        onChange={setOwner}
        disabled={prefill !== null}
        options={ownerChoices}
        helper={owners.error ? tr('The owner list could not be loaded.') : undefined}
        error={submitted ? errors.owner : null}
      />
      <TextField
        label={tr('Amount (₫)')}
        type="number"
        required
        value={amount}
        onChange={setAmount}
        readOnly={prefill !== null}
        helper={Number.isFinite(amountValue) && amountValue !== 0 ? `${amountValue > 0 ? tr('Credit') : tr('Debit')} ${formatVnd(Math.abs(amountValue))}` : tr('Positive = credit, negative = debit')}
        error={submitted ? errors.amount : null}
      />
      <TextAreaField label={tr('Reason')} required value={reason} onChange={setReason} maxLength={500} error={submitted ? errors.reason : null} />
      {!prefill && (
        <TextField
          label={tr('Sanction ID (optional)')}
          type="number"
          value={sanction}
          onChange={setSanction}
          helper={tr('Link a penalty to an SLA sanction.')}
          error={submitted ? errors.sanction : null}
        />
      )}
    </AdminDialog>
  );
};

type Pending = { kind: 'approve' | 'reject'; adjustment: FinancialAdjustmentDto } | null;

/**
 * Finance / Adjustments (US-080 AC3): bút toán điều chỉnh có lý do và người duyệt – chỉ thêm, không sửa / xóa.
 * Bộ lọc (trạng thái, đã gắn kỳ, chủ bãi, tìm kiếm, trang) nằm trên URL.
 */
export const AdjustmentsPage: React.FC = () => {
  const toast = useAdminToast();
  const params = useListParams();
  const page = params.page;
  const statusParam = params.get('status');
  const attachedParam = params.get('attached');
  const query = {
    status: isStatus(statusParam) ? statusParam : null,
    attached: attachedParam === 'true' ? true : attachedParam === 'false' ? false : null,
    ownerProfileId: positiveInt(params.get('owner')),
    search: params.get('q') || null,
  };
  const queryKey = JSON.stringify(query);
  const [creating, setCreating] = useState<CreatePrefill | null | false>(false);
  const [pending, setPending] = useState<Pending>(null);

  const list = useAdminQuery(() => adminSettlementsApi.adjustments(query, page, DEFAULT_PAGE_SIZE), [queryKey, page], (d) => d.items.length === 0);
  const rows = list.data?.items ?? [];
  const { byOwner } = useOwnerAccounts(rows.map((r) => r.ownerProfileId));
  const nameOf = usePersonNames(rows.flatMap((r) => [r.createdByUserId, r.approvedByUserId]));
  const owners = useOwnerOptions();
  const reversed = new Set(rows.map((r) => r.reversesAdjustmentId).filter((id): id is number => id !== null));

  /** 409 → tải lại rồi ném lỗi để dialog hiển thị. */
  const run = async (label: string, call: () => Promise<unknown>) => {
    try {
      await call();
    } catch (err: unknown) {
      const e = actionError(err);
      if (e.conflict) list.refetch();
      throw new Error(e.message);
    }
    toast.show({ type: 'success', title: label });
    list.refetch();
  };

  const columns: DataTableColumn<FinancialAdjustmentDto>[] = [
    {
      key: 'owner',
      header: tr('Owner'),
      render: (r) => {
        const account = byOwner.get(r.ownerProfileId);
        const link = ownerLink(account);
        return (
          <CellTwoLine
            primary={link ? <CellLink to={link}>{ownerLabel(r.ownerProfileId, account)}</CellLink> : ownerLabel(r.ownerProfileId, account)}
          />
        );
      },
    },
    {
      key: 'settlement',
      header: tr('Settlement'),
      width: 170,
      render: (r) =>
        r.settlementId ? (
          <CellLink to={`${SETTLEMENTS_PATH}?settlement=${r.settlementId}`}>{r.settlementCode ?? tr('Open settlement')}</CellLink>
        ) : (
          <CellMuted>{r.status === 'Approved' ? tr('Next draft') : EMPTY}</CellMuted>
        ),
    },
    { key: 'amount', header: tr('Amount'), width: 120, align: 'right', render: (r) => <Money value={r.amount} /> },
    {
      key: 'reason',
      header: tr('Reason'),
      render: (r) => (
        <CellTwoLine
          primary={r.reason}
          secondary={[SOURCE_LABEL[r.sourceType] ?? r.sourceType, r.sourceReference, r.reversesAdjustmentId ? 'reverses an earlier adjustment' : null]
            .filter(Boolean)
            .join(' · ')}
        />
      ),
    },
    {
      key: 'status',
      header: tr('Status'),
      width: 150,
      render: (r) => (
        <CellTwoLine
          primary={<StatusIndicator value={r.status} />}
          secondary={r.approvedByUserId ? tr('by {0}', nameOf(r.approvedByUserId)) : r.rejectReason ?? undefined}
        />
      ),
    },
    {
      key: 'created',
      header: tr('Created by'),
      width: 170,
      render: (r) => <CellTwoLine primary={nameOf(r.createdByUserId)} secondary={formatDateTimeIct(r.createdAtUtc)} />,
    },
    {
      key: 'actions',
      header: '',
      width: 180,
      render: (r) =>
        r.status === 'PendingApproval' ? (
          <span className="flex gap-1">
            <AdminButton variant="secondary" onClick={() => setPending({ kind: 'approve', adjustment: r })}>{tr('Approve')}</AdminButton>
            <AdminButton variant="ghost" onClick={() => setPending({ kind: 'reject', adjustment: r })}>{tr('Reject')}</AdminButton>
          </span>
        ) : r.status === 'Approved' && r.reversesAdjustmentId === null && !reversed.has(r.id) ? (
          <AdminButton variant="ghost" onClick={() => setCreating({ ownerProfileId: r.ownerProfileId, amount: -r.amount, reverses: r })}>
            {tr('Reverse')}
          </AdminButton>
        ) : null,
    },
  ];

  const hasFilter = Object.values(query).some((v) => v !== null);

  return (
    <ListScreen
      title={tr('Adjustments')}
      subtitle={list.data ? tr('{0} adjustments · positive = credit to owner, negative = debit', formatNumber(list.data.totalCount)) : undefined}
      actions={
        <AdminButton variant="onNavy" icon="plus" onClick={() => setCreating(null)}>
          {tr('Create adjustment')}
        </AdminButton>
      }
      top={
        <Banner tone="info">
          {tr('Adjustments are never edited or deleted. Each needs a reason and approval by a different admin; approved adjustments are attached to the owner\'s next Draft settlement when it is generated or regenerated.')}
        </Banner>
      }
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Approval')}
            value={query.status ?? ''}
            onChange={(v) => params.set({ status: v || null })}
            options={[
              { value: '', label: tr('All') },
              { value: 'PendingApproval', label: tr('Pending approval') },
              { value: 'Approved', label: tr('Approved') },
              { value: 'Rejected', label: tr('Rejected') },
            ]}
          />
        </FilterColumn>
      }
      toolbar={
        <ToolbarRow>
          <SearchBox placeholder={tr('Search reason or source reference…')} width={280} value={params.get('q')} onSearch={(q) => params.set({ q: q || null })} />
          <ToolbarSelect
            label={tr('Owner')}
            width={240}
            value={params.get('owner')}
            onChange={(v) => params.set({ owner: v || null })}
            options={[
              { value: '', label: tr('All owners') },
              ...(owners.data ?? []).map((o) => ({ value: String(o.ownerProfileId), label: o.label })),
            ]}
          />
          <ToolbarSelect
            label={tr('Settlement')}
            width={170}
            value={attachedParam}
            options={[{ value: '', label: tr('Any') }, { value: 'true', label: tr('Attached') }, { value: 'false', label: tr('Not attached') }]}
            onChange={(v) => params.set({ attached: v || null })}
          />
          {hasFilter && (
            <AdminButton variant="ghost" className="adm-motion-fade" onClick={() => params.set({ status: null, attached: null, owner: null, q: null })}>
              {tr('Clear filters')}
            </AdminButton>
          )}
        </ToolbarRow>
      }
    >
      <DataTable
        animateRows
        busy={list.isFetching && list.data !== null}
        columns={columns}
        rows={list.status === 'ready' ? rows : []}
        rowKey={(r) => r.id}
        placeholder={
          <QueryState
            status={list.status}
            error={list.error}
            onRetry={list.refetch}
            copy={{
              emptyTitle: hasFilter ? tr('No adjustments match') : tr('No adjustments yet'),
              emptyMessage: hasFilter ? tr('Try other filters.') : tr('Create an adjustment to correct a closed settlement.'),
              errorTitle: tr('Could not load adjustments'),
              service: 'PaymentService',
            }}
          />
        }
        footer={
          list.data && list.data.totalCount > DEFAULT_PAGE_SIZE && (
            <Pagination page={page} pageSize={DEFAULT_PAGE_SIZE} totalCount={list.data.totalCount} onPageChange={params.setPage} />
          )
        }
      />

      {creating !== false && (
        <CreateAdjustmentDialog
          prefill={creating}
          onClose={() => setCreating(false)}
          onDone={(created) => {
            setCreating(false);
            toast.show({ type: 'success', title: tr('Adjustment created'), message: tr('{0} · waiting for approval by another admin.', formatSignedVnd(created.amount)) });
            list.refetch();
          }}
        />
      )}
      {pending?.kind === 'approve' && (
        <ActionDialog
          open
          title={tr('Approve adjustment?')}
          description={tr('{0} for {1}: {2}', formatSignedVnd(pending.adjustment.amount), ownerLabel(pending.adjustment.ownerProfileId, byOwner.get(pending.adjustment.ownerProfileId)), pending.adjustment.reason)}
          confirmLabel={tr('Approve')}
          onClose={() => setPending(null)}
          onSubmit={() => run(tr('Adjustment approved'), () => adminSettlementsApi.approveAdjustment(pending.adjustment.id, pending.adjustment.rowVersion))}
        />
      )}
      {pending?.kind === 'reject' && (
        <ActionDialog
          open
          destructive
          title={tr('Reject adjustment?')}
          description={tr('A rejected adjustment is never applied to a settlement.')}
          confirmLabel={tr('Reject')}
          field={{ label: tr('Reason'), required: true, requiredMessage: tr('A reason is required.'), maxLength: 500 }}
          onClose={() => setPending(null)}
          onSubmit={(reason) =>
            run(tr('Adjustment rejected'), () => adminSettlementsApi.rejectAdjustment(pending.adjustment.id, pending.adjustment.rowVersion, reason))
          }
        />
      )}
    </ListScreen>
  );
};
