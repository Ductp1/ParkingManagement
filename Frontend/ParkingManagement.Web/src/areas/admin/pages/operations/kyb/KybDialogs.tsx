import React, { useState } from 'react';
import { tr } from '@/i18n';
import { useOwnerNames } from '../../../hooks/useOwnerNames';
import { adminKybApi } from '@/api/adminKybApi';
import { fileUploadApi } from '@/api/fileUploadApi';
import type { AdminKybApplicationDetailDto } from '@/types/adminKyb';
import { ActionDialog } from '../../../components/ActionDialog';
import { AdminDialog, DialogSummary } from '../../../components/AdminDialog';
import { Banner } from '../../../components/Banner';
import { DateTimeField, RadioField, TextAreaField, TextField } from '../../../components/FormFields';
import { formatDate, formatNumber, localInputToUtcIso } from '../../../utils/format';
import { kybCode } from './kybFormat';

export type KybDialogType = 'startReview' | 'reject' | 'requestInfo' | 'scheduleSurvey' | 'recordSurvey';

interface KybDialogsProps {
  kyb: AdminKybApplicationDetailDto;
  open: KybDialogType | null;
  onClose: () => void;
  /** Gọi sau khi API thành công: bật toast (Figma "Result – …") và tải lại chi tiết. */
  onDone: (title: string, message: string) => void;
}

const ScheduleSurveyDialog: React.FC<{
  open: boolean;
  summary: React.ReactNode;
  reschedule: boolean;
  onClose: () => void;
  onSubmit: (atUtc: string, note: string) => Promise<void>;
}> = ({ open, summary, reschedule, onClose, onSubmit }) => {
  const [at, setAt] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [pastError, setPastError] = useState<string | null>(null);

  const atIso = localInputToUtcIso(at);
  const atError = !at ? tr('Survey date & time is required.') : pastError;

  const changeAt = (value: string) => {
    setAt(value);
    setPastError(null);
  };

  const confirm = async () => {
    setSubmitted(true);
    if (!atIso) return;
    if (new Date(atIso).getTime() <= Date.now()) {
      setPastError(tr('Choose a date in the future.'));
      return;
    }
    setSubmitting(true);
    setApiError(null);
    try {
      await onSubmit(atIso, note.trim());
      setAt('');
      setNote('');
      setSubmitted(false);
      onClose();
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open={open}
      title={reschedule ? tr('Reschedule field survey') : tr('Schedule field survey')}
      description={tr('Marks a site visit as required and schedules it. Any previous visit result is cleared.')}
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel={tr('Save schedule')}
      submitting={submitting}
      error={apiError}
    >
      {summary}
      <DateTimeField label={tr('Survey date & time')} required value={at} onChange={changeAt} error={submitted ? atError : null} />
      <TextAreaField label={tr('Survey note')} value={note} onChange={setNote} maxLength={2000} />
    </AdminDialog>
  );
};

/** Ghi kết quả khảo sát (mục 6): đạt / không đạt, người khảo sát và biên bản tóm tắt – cả ba bắt buộc. */
const RecordSurveyDialog: React.FC<{
  open: boolean;
  summary: React.ReactNode;
  scheduledAtUtc: string | null;
  onClose: () => void;
  onSubmit: (passed: boolean, surveyorName: string, note: string, files: File[]) => Promise<void>;
}> = ({ open, summary, scheduledAtUtc, onClose, onSubmit }) => {
  const [outcome, setOutcome] = useState('');
  const [surveyor, setSurveyor] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const confirm = async () => {
    setSubmitted(true);
    if (files.length > 10) return;
    if (!outcome || !surveyor.trim() || !note.trim()) return;
    setSubmitting(true);
    setApiError(null);
    try {
      await onSubmit(outcome === 'passed', surveyor.trim(), note.trim(), files);
      setFiles([]);
      setOutcome('');
      setSurveyor('');
      setNote('');
      setSubmitted(false);
      onClose();
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open={open}
      title={tr('Record field survey result')}
      description={tr('Records the site visit as done now. Lots over 50 slots need a passed survey before approval.')}
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel={tr('Save result')}
      submitting={submitting}
      error={apiError}
    >
      {summary}
      <Banner tone="info">{tr('Scheduled')}{' '}{formatDate(scheduledAtUtc)}.</Banner>
      <fieldset className="flex flex-col gap-2">
        <legend className="adm-type-body-strong mb-1 text-(--admin-text-primary)">{tr('Outcome *')}</legend>
        <RadioField
          name="survey-outcome"
          value={outcome}
          onChange={setOutcome}
          options={[
            { value: 'passed', label: tr('Passed – the site matches the application') },
            { value: 'failed', label: tr('Failed – blocks approval (request more info, reschedule or reject)') },
          ]}
        />
        {submitted && !outcome && <span className="adm-type-body-small text-(--admin-status-danger)">{tr('Choose passed or failed.')}</span>}
      </fieldset>
      <TextField
        label={tr('Surveyor')}
        required
        value={surveyor}
        onChange={setSurveyor}
        maxLength={200}
        placeholder={tr('Who visited the site')}
        error={submitted && !surveyor.trim() ? tr('The surveyor is required.') : null}
      />
      <TextAreaField
        label={tr('Survey findings')}
        required
        value={note}
        onChange={setNote}
        maxLength={2000}
        placeholder={tr('Entrance, signage, fire equipment, slot layout…')}
        error={submitted && !note.trim() ? tr('Describe what the survey found.') : null}
      />
      <label className="adm-type-body-small flex flex-col gap-1 text-(--admin-text-secondary)">
        {tr('Report files (optional, up to 10 · PDF, JPG, PNG · max 10 MB each)')}
        <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        {files.length > 10 && (
          <span role="alert" className="text-(--admin-status-danger)">
            {tr('Choose at most 10 files.')}
          </span>
        )}
      </label>
    </AdminDialog>
  );
};

/**
 * Dialog của màn KYB Detail: Claim review (StartReview) / Reject / Request more info / Schedule field survey / Record survey result.
 * Duyệt KYB nằm ở panel hợp đồng bãi (tải bản hợp đồng đã ký = duyệt, US-116 design v9).
 * Lỗi 400 / 409 từ ParkingService (thông điệp tiếng Việt) hiện ngay trên dialog.
 */
export const KybDialogs: React.FC<KybDialogsProps> = ({ kyb, open, onClose, onDone }) => {
  const lot = kyb.parkingLot;
  const ownerName = useOwnerNames([lot.ownerProfileId]);
  const summary = (
    <DialogSummary title={`${kybCode(kyb.id)} · ${lot.name}`} subtitle={tr('{0} · {1} slots', ownerName(lot.ownerProfileId), formatNumber(lot.totalSlots))} />
  );

  return (
    <>
      <ActionDialog
        open={open === 'startReview'}
        title={tr('Claim this review')}
        description={tr('You become the reviewer and the owner can no longer edit the application until you request more info. Needed before you can schedule the survey, design the layout or create the lot contract.')}
        confirmLabel={tr('Claim review')}
        onClose={onClose}
        onSubmit={async () => {
          await adminKybApi.startReview(kyb.id);
          onDone(tr('Review claimed'), tr('{0} is now Under review – you are the reviewer.', kybCode(kyb.id)));
        }}
      >
        {summary}
      </ActionDialog>

      <ActionDialog
        open={open === 'reject'}
        title={tr('Reject KYB')}
        description={tr('The review is rejected; the lot stays pending approval.')}
        confirmLabel={tr('Reject')}
        destructive
        field={{
          label: tr('Reject reason'),
          required: true,
          requiredMessage: tr('A reason is required.'),
          placeholder: tr('Which document failed, and why?'),
          helper: tr('The owner sees this reason.'),
          maxLength: 1000,
        }}
        onClose={onClose}
        onSubmit={async (reason) => {
          await adminKybApi.reject(kyb.id, { reason });
          onDone(tr('KYB rejected'), tr('{0} was rejected.', kybCode(kyb.id)));
        }}
      >
        {summary}
      </ActionDialog>

      <ActionDialog
        open={open === 'requestInfo'}
        title={tr('Request more information')}
        description={tr('The owner is asked for more information and can edit and resubmit.')}
        confirmLabel={tr('Send request')}
        field={{
          label: tr('What is missing'),
          required: true,
          requiredMessage: tr('Tell the owner what to fix.'),
          placeholder: tr('List the documents or photos to add.'),
          helper: tr('Kept with the application and the audit log.'),
          maxLength: 1000,
        }}
        onClose={onClose}
        onSubmit={async (note) => {
          await adminKybApi.requestInfo(kyb.id, { note });
          onDone(tr('Info requested'), tr('{0} is now Needs more info.', kybCode(kyb.id)));
        }}
      >
        {summary}
      </ActionDialog>

      <ScheduleSurveyDialog
        open={open === 'scheduleSurvey'}
        summary={summary}
        reschedule={kyb.fieldSurveyAtUtc !== null}
        onClose={onClose}
        onSubmit={async (atUtc, note) => {
          await adminKybApi.scheduleSurvey(kyb.id, { fieldSurveyAtUtc: atUtc, note: note || null });
          onDone(tr('Survey scheduled'), tr('Field survey on {0}.', formatDate(atUtc)));
        }}
      />

      <RecordSurveyDialog
        open={open === 'recordSurvey'}
        summary={summary}
        scheduledAtUtc={kyb.fieldSurveyAtUtc}
        onClose={onClose}
        onSubmit={async (passed, surveyorName, note, files) => {
          const uploaded = await Promise.all(files.map((f) => fileUploadApi.uploadKybDocument(f, lot.id, 'SurveyReport')));
          const reportUrls = uploaded.map((u) => u.url);
          await adminKybApi.recordSurveyResult(kyb.id, { passed, surveyorName, note, ...(reportUrls.length > 0 && { reportUrls }) });
          onDone(tr('Survey recorded'), tr('{0} field survey {1}.', kybCode(kyb.id), passed ? tr('passed') : tr('failed')));
        }}
      />
    </>
  );
};
