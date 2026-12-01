import React, { useState } from 'react';
import { tr } from '@/i18n';
import { useOwnerOptions } from '../../../hooks/useOwnerOptions';
import { adminSettlementsApi } from '@/api/adminSettlementsApi';
import type {
  OwnerPayoutAccountDto,
  SettlementGenerationResultDto,
  SettlementPeriodDto,
  SettlementSummaryDto,
} from '@/types/adminSettlements';
import { AdminDialog } from '../../../components/AdminDialog';
import { DetailRow } from '../../../components/DetailRow';
import { DateTimeField, SelectField, TextField } from '../../../components/FormFields';
import { formatVnd, localInputToUtcIso, nowLocalInputValue } from '../../../utils/format';
import { actionError, bankLabel, formatPeriod, ownerLabel, periodOptionLabel } from './settlementFormat';

// ===================== Generate =====================

/**
 * Admin sinh kỳ (hoặc tính lại kỳ Draft) cho một kỳ đã kết thúc – mọi chủ bãi có phát sinh hoặc một chủ bãi.
 * Khoản giữ tranh chấp được nạp bằng JWT Admin nên kỳ không còn bị chặn "HoldsNotLoaded".
 */
export const GenerateSettlementsDialog: React.FC<{
  periods: SettlementPeriodDto[];
  onClose: () => void;
  onDone: (result: SettlementGenerationResultDto) => void;
}> = ({ periods, onClose, onDone }) => {
  const ended = periods.filter((p) => p.hasEnded);
  const [periodStart, setPeriodStart] = useState(ended[0]?.periodStart ?? '');
  const [owner, setOwner] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const ownerId = owner === '' ? null : Number(owner);
  const owners = useOwnerOptions();

  const confirm = async () => {
    setSubmitting(true);
    setApiError(null);
    try {
      onDone(await adminSettlementsApi.generate(periodStart || null, ownerId));
    } catch (err: unknown) {
      setApiError(actionError(err).message);
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open
      title={tr('Generate settlements')}
      description={tr('Creates Draft settlements for an ended period, or recalculates existing Drafts.')}
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel={tr('Generate')}
      submitting={submitting}
      error={apiError}
      footerNote={tr('Submitted / approved settlements are never changed.')}
    >
      <SelectField
        label={tr('Period')}
        value={periodStart}
        onChange={setPeriodStart}
        options={ended.map((p) => ({ value: p.periodStart, label: periodOptionLabel(p) }))}
        placeholder={ended.length === 0 ? tr('Latest ended period') : undefined}
        helper={ended.length === 0 ? tr('The calendar is created on the first run – leave empty to use the latest ended period.') : undefined}
      />
      <SelectField
        label={tr('Lot owner (optional)')}
        value={owner}
        onChange={setOwner}
        placeholder={tr('All owners with activity')}
        options={[
          ...(owners.data ?? []).map((o) => ({ value: String(o.ownerProfileId), label: o.label })),
        ]}
        helper={owners.error ? tr('The owner list could not be loaded.') : undefined}
      />
    </AdminDialog>
  );
};

// ===================== Mark paid =====================

/** Approved → Paid sau khi chuyển khoản: mã giao dịch ngân hàng bắt buộc, ngày chuyển không ở tương lai. */
export const MarkPaidDialog: React.FC<{
  settlement: SettlementSummaryDto;
  account: OwnerPayoutAccountDto | undefined;
  onClose: () => void;
  onDone: (updated: SettlementSummaryDto) => void;
  onConflict: () => void;
}> = ({ settlement, account, onClose, onDone, onConflict }) => {
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState(nowLocalInputValue);
  // Mốc so sánh "tương lai" chốt lúc mở dialog (render phải thuần – không gọi Date.now mỗi lần render); server vẫn kiểm tra lại.
  const [openedAt] = useState(() => Date.now());
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const paidAtIso = localInputToUtcIso(paidAt);
  const referenceError = reference.trim() === '' ? tr('A payout reference is required.') : reference.trim().length > 100 ? tr('Max 100 characters.') : null;
  const dateError = !paidAtIso ? tr('Transfer date is required.') : new Date(paidAtIso).getTime() > openedAt + 5 * 60_000 ? tr('Transfer date cannot be in the future.') : null;

  const confirm = async () => {
    setSubmitted(true);
    if (referenceError || dateError || !paidAtIso) return;
    setSubmitting(true);
    setApiError(null);
    try {
      onDone(await adminSettlementsApi.markPaid(settlement.id, settlement.rowVersion, reference.trim(), paidAtIso));
    } catch (err: unknown) {
      const e = actionError(err);
      setApiError(e.message);
      setSubmitting(false);
      if (e.conflict) onConflict();
    }
  };

  return (
    <AdminDialog
      open
      title={tr('Mark {0} as paid', settlement.code)}
      description={tr('Record the bank transfer of the net payout. This cannot be undone.')}
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel={tr('Mark as paid')}
      submitting={submitting}
      error={apiError}
    >
      <div className="rounded-[2px] border border-(--admin-border-default)">
        <DetailRow label={tr('Owner')}>{ownerLabel(settlement.ownerProfileId, account)}</DetailRow>
        <DetailRow label={tr('Period')}>{formatPeriod(settlement.periodStart, settlement.periodEnd)}</DetailRow>
        <DetailRow label={tr('Bank account')}>{bankLabel(account) ?? tr('No payout account on file')}</DetailRow>
        <DetailRow label={tr('Net payout')}>
          <strong>{formatVnd(settlement.netPayout)}</strong>
        </DetailRow>
      </div>
      <TextField
        label={tr('Payout reference')}
        required
        value={reference}
        onChange={setReference}
        maxLength={100}
        placeholder={tr('Bank transaction ID, e.g. FT26314XYZ')}
        error={submitted ? referenceError : null}
      />
      <DateTimeField label={tr('Transferred at')} required value={paidAt} onChange={setPaidAt} helper={tr('Your local time')} error={submitted ? dateError : null} />
    </AdminDialog>
  );
};
