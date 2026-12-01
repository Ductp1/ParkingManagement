import React, { useState } from 'react';
import { tr } from '@/i18n';
import { useOwnerNames } from '../../../hooks/useOwnerNames';
import { Link } from 'react-router-dom';
import { adminKybApi } from '@/api/adminKybApi';
import {
  MisdeclarationCaseStatus,
  MisdeclarationCategory,
  MisdeclarationSeverity,
  type LotMisdeclarationCaseDto,
  type LotMisdeclarationDto,
  type OwnerBanResultDto,
} from '@/types/adminKyb';
import { ActionDialog } from '../../../components/ActionDialog';
import { AdminDialog, DialogSummary } from '../../../components/AdminDialog';
import { Banner } from '../../../components/Banner';
import { SelectField, TextAreaField, TextField, type SelectOption } from '../../../components/FormFields';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatDateTimeIct } from '../../../utils/format';


export type MisdeclarationDialogType = 'report' | 'escalate' | 'resolve' | 'ban';

const MIN_DAYS = 1;
const MAX_DAYS = 30;
const USERS_PATH = '/admin/operations/users';

const SEVERITY_OPTIONS: SelectOption[] = [
  { value: MisdeclarationSeverity.Minor, label: tr('Minor – warn and set a fix deadline') },
  { value: MisdeclarationSeverity.Suspected, label: tr('Suspected – suspend lot, 24 h to explain') },
];

const CATEGORY_OPTIONS: SelectOption[] = Object.values(MisdeclarationCategory).map((c) => ({ value: c, label: humanizeEnum(c) }));

/** US-056: booking đã xác nhận không bị hủy tự động khi bãi bị tạm khóa / cấm (BookingService xử lý sau – handoff). */
const BookingsWarning: React.FC = () => <Banner tone="warning">{tr('Confirmed bookings will not be cancelled automatically.')}</Banner>;

interface ReportDialogProps {
  open: boolean;
  view: LotMisdeclarationDto;
  summary: React.ReactNode;
  onClose: () => void;
  onDone: (title: string, message: string) => void;
}

/** Report misdeclaration: Minor (cảnh báo, hạn sửa 1–30 ngày) hoặc Suspected (tạm khóa, hạn giải trình 24h cố định). */
const ReportDialog: React.FC<ReportDialogProps> = ({ open, view, summary, onClose, onDone }) => {
  const [severity, setSeverity] = useState('');
  const [category, setCategory] = useState('');
  const [finding, setFinding] = useState('');
  const [days, setDays] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const minor = severity === MisdeclarationSeverity.Minor;
  const suspected = severity === MisdeclarationSeverity.Suspected;
  const daysValue = days.trim() === '' ? null : Number(days);
  const daysError =
    minor && daysValue !== null && !(Number.isInteger(daysValue) && daysValue >= MIN_DAYS && daysValue <= MAX_DAYS)
      ? tr('Enter a whole number from {0} to {1}.', MIN_DAYS, MAX_DAYS)
      : null;
  const errors = {
    severity: severity ? null : tr('Choose a severity.'),
    category: category ? null : tr('Choose what was misdeclared.'),
    finding: finding.trim() ? null : tr('Describe what was misdeclared.'),
    days: daysError,
  };

  const reset = () => {
    setSeverity('');
    setCategory('');
    setFinding('');
    setDays('');
    setSubmitted(false);
    setApiError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const confirm = async () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    setSubmitting(true);
    setApiError(null);
    try {
      const result = await adminKybApi.openMisdeclarationCase(view.parkingLot.id, {
        severity: severity as MisdeclarationSeverity,
        category: category as MisdeclarationCategory,
        finding: finding.trim(),
        correctionDays: minor ? daysValue : null,
      });
      reset();
      onClose();
      const due = formatDateTimeIct(result.openCase?.dueAtUtc);
      onDone(
        suspected ? tr('Lot suspended') : tr('Warning sent'),
        suspected ? tr('{0} is hidden from search; explanation due {1}.', view.parkingLot.name, due) : tr('Fix deadline {0}.', due)
      );
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open={open}
      title={tr('Report misdeclaration')}
      description={tr('Opens a misdeclaration case for this live lot. Only one case can be open per lot.')}
      onClose={close}
      onConfirm={confirm}
      confirmLabel={suspected ? tr('Suspend lot') : tr('Send warning')}
      destructive={suspected}
      submitting={submitting}
      error={apiError}
    >
      {summary}
      <SelectField
        label={tr('Severity')}
        required
        value={severity}
        onChange={setSeverity}
        options={SEVERITY_OPTIONS}
        error={submitted ? errors.severity : null}
      />
      <SelectField
        label={tr('What was misdeclared')}
        required
        value={category}
        onChange={setCategory}
        options={CATEGORY_OPTIONS}
        error={submitted ? errors.category : null}
      />
      <TextAreaField
        label={tr('Finding')}
        required
        value={finding}
        onChange={setFinding}
        maxLength={1000}
        placeholder={tr('What differs from the declaration, and the evidence.')}
        helper={tr('Sent to the owner and saved in the audit log.')}
        error={submitted ? errors.finding : null}
      />
      {minor && (
        <TextField
          label={tr('Fix deadline')}
          type="number"
          value={days}
          onChange={setDays}
          suffix={tr('days')}
          placeholder={String(view.minorCorrectionDays)}
          helper={tr('Empty = {0} days (default). {1}–{2} days.', view.minorCorrectionDays, MIN_DAYS, MAX_DAYS)}
          error={submitted ? errors.days : null}
        />
      )}
      {suspected && (
        <>
          <Banner tone="danger">
            {tr('Lot status Active → Suspended; the lot is hidden from search. The owner has')}{' '}{view.responseWindowHours}{' '}{tr('h to explain.')}
          </Banner>
          <BookingsWarning />
        </>
      )}
    </AdminDialog>
  );
};

interface MisdeclarationDialogsProps {
  view: LotMisdeclarationDto;
  open: MisdeclarationDialogType | null;
  onClose: () => void;
  /** Gọi sau khi API thành công: bật toast và tải lại panel + hồ sơ KYB (trạng thái bãi đổi). */
  onDone: (title: string, message: string) => void;
}

const banMessage = (r: OwnerBanResultDto) =>
  tr('{0} lot(s) suspended permanently, {1} KYB application(s) rejected.', r.suspendedLotIds.length, r.rejectedKybApplicationIds.length);

/**
 * Dialog của panel Misdeclaration (US-056): Report / Escalate / Resolve / Ban owner.
 * Lỗi 400 / 409 từ ParkingService (thông điệp tiếng Việt) hiện ngay trên dialog.
 */
export const MisdeclarationDialogs: React.FC<MisdeclarationDialogsProps> = ({ view, open, onClose, onDone }) => {
  const lot = view.parkingLot;
  const current: LotMisdeclarationCaseDto | null = view.openCase;
  const ownerName = useOwnerNames([lot.ownerProfileId]);
  const summary = <DialogSummary title={lot.name} subtitle={`${ownerName(lot.ownerProfileId)} · ${lot.address}`} />;
  const caseSummary = current && (
    <DialogSummary
      title={tr('Case #{0} · {1}', current.id, humanizeEnum(current.category))}
      subtitle={tr('{0} · due {1}{2}', humanizeEnum(current.status), formatDateTimeIct(current.dueAtUtc), current.isOverdue ? tr(' · Overdue') : '')}
    />
  );

  return (
    <>
      <ReportDialog open={open === 'report'} view={view} summary={summary} onClose={onClose} onDone={onDone} />

      {current && (
        <>
          <ActionDialog
            open={open === 'escalate'}
            title={tr('Escalate to suspension')}
            description={tr('Case Warned → Suspended; lot Active → Suspended; the owner gets {0} h to explain.', view.responseWindowHours)}
            confirmLabel={tr('Suspend lot')}
            destructive
            field={{
              label: tr('Reason'),
              required: true,
              requiredMessage: tr('A reason is required.'),
              placeholder: tr('For example: the fix deadline passed without changes.'),
              helper: tr('Saved to LotMisdeclarationCases.EscalationNote and the audit log.'),
              maxLength: 1000,
            }}
            onClose={onClose}
            onSubmit={async (note) => {
              await adminKybApi.escalateMisdeclarationCase(lot.id, current.id, { note });
              onDone(tr('Lot suspended'), tr('{0} is hidden from search.', lot.name));
            }}
          >
            {caseSummary}
            <BookingsWarning />
          </ActionDialog>

          <ActionDialog
            open={open === 'resolve'}
            title={current.status === MisdeclarationCaseStatus.Suspended ? tr('Resolve and reinstate lot') : tr('Resolve warning')}
            description={
              current.status === MisdeclarationCaseStatus.Suspended
                ? tr('Case → Resolved; lot Suspended → Active and visible in search again.')
                : tr('Case → Resolved; the lot stays Active.')
            }
            confirmLabel={current.status === MisdeclarationCaseStatus.Suspended ? tr('Reinstate lot') : tr('Resolve')}
            field={{
              label: tr('Conclusion'),
              required: true,
              requiredMessage: tr('A conclusion is required.'),
              placeholder: tr('What the owner corrected or how they explained it.'),
              helper: tr('Saved to LotMisdeclarationCases.ResolutionNote and the audit log.'),
              maxLength: 1000,
            }}
            onClose={onClose}
            onSubmit={async (note) => {
              const reinstate = current.status === MisdeclarationCaseStatus.Suspended;
              await adminKybApi.resolveMisdeclarationCase(lot.id, current.id, { note });
              onDone(reinstate ? tr('Lot reinstated') : tr('Case resolved'), reinstate ? tr('{0} is Active again.', lot.name) : tr('Case #{0} closed.', current.id));
            }}
          >
            {caseSummary}
          </ActionDialog>

          <ActionDialog
            open={open === 'ban'}
            title={tr('Ban owner for fraud')}
            description={tr('Confirms deliberate fraud. Cannot be undone from this screen.')}
            confirmLabel={tr('Ban owner')}
            destructive
            field={{
              label: tr('Reason'),
              required: true,
              requiredMessage: tr('A reason is required.'),
              placeholder: tr('For example: forged business licence, deliberately inflated capacity.'),
              helper: tr('Saved on every closed case and in the audit log.'),
              maxLength: 1000,
            }}
            onClose={onClose}
            onSubmit={async (reason) => {
              const result = await adminKybApi.banLotOwner(lot.id, current.id, { reason });
              onDone(tr('Owner banned'), banMessage(result));
            }}
          >
            {caseSummary}
            <Banner tone="danger">
              {tr('Every Active or Pending approval lot of')}{' '}{ownerName(lot.ownerProfileId)}{' '}{tr('becomes Suspended permanently, open KYB applications are rejected and other open cases are closed as Banned. Data is kept (no deletion).')}
            </Banner>
            <BookingsWarning />
            <Banner tone="info">
              {tr('The owner account is not locked here. Lock it in')}{' '}
              <Link to={USERS_PATH} className="underline">
                {tr('Users')}
              </Link>{' '}
              → {ownerName(lot.ownerProfileId)}{' '}{tr('→ Lock owner (no end date = permanent ban).')}
            </Banner>
          </ActionDialog>
        </>
      )}
    </>
  );
};
