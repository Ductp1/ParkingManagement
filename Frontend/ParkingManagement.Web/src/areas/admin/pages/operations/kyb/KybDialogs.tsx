import React, { useState } from 'react';
import { adminKybApi } from '@/api/adminKybApi';
import { fileUploadApi } from '@/api/fileUploadApi';
import type { AdminKybApplicationDetailDto } from '@/types/adminKyb';
import { ActionDialog } from '../../../components/ActionDialog';
import { AdminDialog, DialogSummary } from '../../../components/AdminDialog';
import { Banner } from '../../../components/Banner';
import { DateTimeField, RadioField, TextAreaField, TextField } from '../../../components/FormFields';
import { formatDate, formatNumber, localInputToUtcIso } from '../../../utils/format';
import { kybCode, ownerLabel } from './kybFormat';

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
  const atError = !at ? 'Survey date & time is required.' : pastError;

  const changeAt = (value: string) => {
    setAt(value);
    setPastError(null);
  };

  const confirm = async () => {
    setSubmitted(true);
    if (!atIso) return;
    if (new Date(atIso).getTime() <= Date.now()) {
      setPastError('Choose a date in the future.');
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
      title={reschedule ? 'Reschedule field survey' : 'Schedule field survey'}
      description="Marks a site visit as required and schedules it. Any previous visit result is cleared."
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel="Save schedule"
      submitting={submitting}
      error={apiError}
    >
      {summary}
      <DateTimeField label="Survey date & time" required value={at} onChange={changeAt} error={submitted ? atError : null} />
      <TextAreaField label="Survey note" value={note} onChange={setNote} maxLength={2000} />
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
      title="Record field survey result"
      description="Records the site visit as done now. Lots over 50 slots need a passed survey before approval."
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel="Save result"
      submitting={submitting}
      error={apiError}
    >
      {summary}
      <Banner tone="info">Scheduled {formatDate(scheduledAtUtc)}.</Banner>
      <fieldset className="flex flex-col gap-2">
        <legend className="adm-type-body-strong mb-1 text-(--admin-text-primary)">Outcome *</legend>
        <RadioField
          name="survey-outcome"
          value={outcome}
          onChange={setOutcome}
          options={[
            { value: 'passed', label: 'Passed – the site matches the application' },
            { value: 'failed', label: 'Failed – blocks approval (request more info, reschedule or reject)' },
          ]}
        />
        {submitted && !outcome && <span className="adm-type-body-small text-(--admin-status-danger)">Choose passed or failed.</span>}
      </fieldset>
      <TextField
        label="Surveyor"
        required
        value={surveyor}
        onChange={setSurveyor}
        maxLength={200}
        placeholder="Who visited the site"
        error={submitted && !surveyor.trim() ? 'The surveyor is required.' : null}
      />
      <TextAreaField
        label="Survey findings"
        required
        value={note}
        onChange={setNote}
        maxLength={2000}
        placeholder="Entrance, signage, fire equipment, slot layout…"
        error={submitted && !note.trim() ? 'Describe what the survey found.' : null}
      />
      <label className="adm-type-body-small flex flex-col gap-1 text-(--admin-text-secondary)">
        Report files (optional, up to 10 · PDF, JPG, PNG · max 10 MB each)
        <input type="file" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
        {files.length > 10 && (
          <span role="alert" className="text-(--admin-status-danger)">
            Choose at most 10 files.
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
  const summary = (
    <DialogSummary title={`${kybCode(kyb.id)} · ${lot.name}`} subtitle={`${ownerLabel(lot.ownerProfileId)} · ${formatNumber(lot.totalSlots)} slots`} />
  );

  return (
    <>
      <ActionDialog
        open={open === 'startReview'}
        title="Claim this review"
        description="You become the reviewer and the owner can no longer edit the application until you request more info. Needed before you can schedule the survey, design the layout or create the lot contract."
        confirmLabel="Claim review"
        onClose={onClose}
        onSubmit={async () => {
          await adminKybApi.startReview(kyb.id);
          onDone('Review claimed', `${kybCode(kyb.id)} is now Under review – you are the reviewer.`);
        }}
      >
        {summary}
      </ActionDialog>

      <ActionDialog
        open={open === 'reject'}
        title="Reject KYB"
        description="The review is rejected; the lot stays pending approval."
        confirmLabel="Reject"
        destructive
        field={{
          label: 'Reject reason',
          required: true,
          requiredMessage: 'A reason is required.',
          placeholder: 'Which document failed, and why?',
          helper: 'Saved to KybApplications.RejectReason',
          maxLength: 1000,
        }}
        onClose={onClose}
        onSubmit={async (reason) => {
          await adminKybApi.reject(kyb.id, { reason });
          onDone('KYB rejected', `${kybCode(kyb.id)} was rejected.`);
        }}
      >
        {summary}
      </ActionDialog>

      <ActionDialog
        open={open === 'requestInfo'}
        title="Request more information"
        description="The owner is asked for more information and can edit and resubmit."
        confirmLabel="Send request"
        field={{
          label: 'What is missing',
          required: true,
          requiredMessage: 'Tell the owner what to fix.',
          placeholder: 'List the documents or photos to add.',
          helper: 'Saved to KybApplications.ReviewNote and the audit log.',
          maxLength: 1000,
        }}
        onClose={onClose}
        onSubmit={async (note) => {
          await adminKybApi.requestInfo(kyb.id, { note });
          onDone('Info requested', `${kybCode(kyb.id)} is now Needs more info.`);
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
          onDone('Survey scheduled', `Field survey on ${formatDate(atUtc)}.`);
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
          onDone('Survey recorded', `${kybCode(kyb.id)} field survey ${passed ? 'passed' : 'failed'}.`);
        }}
      />
    </>
  );
};
