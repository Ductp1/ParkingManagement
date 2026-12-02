import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminContractTemplatesApi } from '@/api/adminContractTemplatesApi';
import { adminLotContractsApi } from '@/api/adminLotContractsApi';
import { LotContractVersionStatus } from '@/types/adminEnums';
import {
  SPECIAL_TERMS_MAX_LENGTH,
  SPECIAL_TERMS_MAX_LINES,
  type LotContractDetailDto,
  type LotContractTermsRequest,
} from '@/types/adminLotContracts';
import { AdminButton } from '../../../components/AdminButton';
import { AdminDialog, DialogSummary } from '../../../components/AdminDialog';
import { Banner } from '../../../components/Banner';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { DateTimeField, SelectField, TextAreaField, TextField, ToggleField, UploadZone } from '../../../components/FormFields';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { ContractViewer } from './ContractViewer';
import { openContractPreviewTab } from './contractPreviewTab';
import { percentText, saveFile, templateKindLabel, termsErrors, termText } from './lotContractFormat';

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

const TERM_OPTIONS = [
  { value: '12', label: tr('12 months') },
  { value: '24', label: tr('24 months') },
  { value: '36', label: tr('36 months') },
];

/** Lập mới cho một hồ sơ KYB đang thẩm định (L1) hoặc sửa hợp đồng đang chờ ký (L2). */
export type ContractTermsTarget =
  | { mode: 'create'; kybApplicationId: number; lotName: string; ownerLabel: string }
  | { mode: 'revise'; contract: LotContractDetailDto };

interface TermsDialogProps {
  target: ContractTermsTarget;
  onClose: () => void;
  /** Gọi với hợp đồng sau khi lưu. */
  onDone: (contract: LotContractDetailDto, title: string) => void;
}

/**
 * Lập / sửa hợp đồng bãi: Admin chọn loại hợp đồng (mẫu Active), nhập phí nền tảng, ngày hiệu lực, thời hạn, thỏa thuận riêng
 * → Preview toàn màn hình (ContractViewer, lưu được PDF) → lưu. Loại "DOCX file" chỉ cần phí nền tảng (ngày, thời hạn nằm trong file);
 * xem trước loại này tải file DOCX về. Sửa hợp đồng điền sẵn điều khoản + loại hợp đồng của phiên bản đang chờ ký và bắt buộc lý do.
 */
export const ContractTermsDialog: React.FC<TermsDialogProps> = ({ target, onClose, onDone }) => {
  const current =
    target.mode === 'revise' ? target.contract.versions.find((v) => v.status === LotContractVersionStatus.Current) : undefined;
  const templates = useAdminQuery(() => adminContractTemplatesApi.list(), []);
  const active = (templates.data ?? []).filter((t) => t.status === 'Active');
  const [templateId, setTemplateId] = useState(current?.templateId ? String(current.templateId) : '');
  const chosenId = templateId || (active.length === 1 ? String(active[0].id) : '');
  const chosen = active.find((t) => String(t.id) === chosenId);
  const isDocument = chosen?.kind === 'Document';
  const [rate, setRate] = useState(current ? String(current.commissionRate) : '');
  const [effectiveFrom, setEffectiveFrom] = useState(current?.effectiveFrom ?? '');
  const [termMonths, setTermMonths] = useState(current?.termMonths ? String(current.termMonths) : '12');
  const [specialTerms, setSpecialTerms] = useState(current?.specialTerms ?? '');
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  const allErrors = termsErrors({ rate, effectiveFrom, termMonths });
  // Loại DOCX: chỉ kiểm tra phí nền tảng.
  const errors = isDocument ? { rate: allErrors.rate, effectiveFrom: null, termMonths: null } : allErrors;
  const templateError = chosenId ? null : tr('Choose a contract type.');
  const reasonError = target.mode === 'revise' && reason.trim() === '' ? tr('A reason is required.') : null;
  const specialLines = specialTerms.trim() === '' ? 0 : specialTerms.trim().split(/\r?\n/).length;
  const specialError = !isDocument && specialLines > SPECIAL_TERMS_MAX_LINES ? tr('At most {0} lines.', SPECIAL_TERMS_MAX_LINES) : null;
  const invalid = Object.values(errors).some(Boolean) || !!specialError || !!templateError;
  const show = (message: string | null) => (submitted ? message : null);

  const terms = (): LotContractTermsRequest =>
    isDocument
      ? { commissionRate: Number(rate), templateId: Number(chosenId) }
      : {
          commissionRate: Number(rate),
          effectiveFrom,
          termMonths: Number(termMonths),
          specialTerms: specialTerms.trim() === '' ? undefined : specialTerms,
          templateId: Number(chosenId),
        };

  const preview = async () => {
    setSubmitted(true);
    if (invalid) return;
    setBusy('preview');
    setApiError(null);
    // Mẫu DOCX tải file về; mẫu HTML mở tab mới (giữ nguyên hộp thoại và dữ liệu đang nhập).
    const tab = isDocument ? null : openContractPreviewTab();
    try {
      const file =
        target.mode === 'create'
          ? await adminLotContractsApi.previewNew({ ...terms(), kybApplicationId: target.kybApplicationId })
          : await adminLotContractsApi.previewRevision(target.contract.id, terms());
      if (file.blob.type.includes('wordprocessingml')) {
        tab?.close();
        saveFile(file, 'contract-preview.docx');
      } else if (tab) tab.show(await file.blob.text());
      else setPreviewHtml(await file.blob.text());
    } catch (err: unknown) {
      tab?.close();
      setApiError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    setSubmitted(true);
    if (invalid || reasonError) return;
    setBusy('save');
    setApiError(null);
    try {
      const saved =
        target.mode === 'create'
          ? await adminLotContractsApi.create({ ...terms(), kybApplicationId: target.kybApplicationId })
          : await adminLotContractsApi.revise(target.contract.id, { ...terms(), reason: reason.trim() });
      onDone(saved, target.mode === 'create' ? tr('Lot contract created') : tr('Contract revised'));
      onClose();
    } catch (err: unknown) {
      setApiError(errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const summary =
    target.mode === 'create' ? (
      <DialogSummary title={target.lotName} subtitle={target.ownerLabel} />
    ) : (
      <DialogSummary
        title={`${target.contract.contractNumber} · ${target.contract.lotName}`}
        subtitle={tr('{0} · current v{1}', target.contract.businessName, current?.version ?? '—')}
      />
    );

  const templateOptions = active.map((t) => ({ value: String(t.id), label: `${t.name} · ${templateKindLabel(t.kind)}` }));

  return (
    <AdminDialog
      open
      size={960}
      title={target.mode === 'create' ? tr('Create lot contract') : tr('Revise lot contract')}
      description={
        target.mode === 'create'
          ? tr('Generates contract v1 for this lot from the chosen contract type. Send it to the owner; uploading the signed contract approves the KYB.')
          : tr('Generates v{0} with the same contract number; the current version becomes Superseded.', (current?.version ?? 0) + 1)
      }
      confirmLabel={target.mode === 'create' ? tr('Create contract') : tr('Save revision')}
      onClose={onClose}
      onConfirm={confirm}
      submitting={busy === 'save'}
      error={apiError ?? (templates.error ? tr('Could not load contract types: {0}', templates.error.message) : null)}
      footerNote={tr('Email to the owner is not automated yet – download the file from the versions table.')}
    >
      {summary}
      <SelectField
        label={tr('Contract type')}
        required
        value={chosenId}
        onChange={setTemplateId}
        options={templateOptions}
        placeholder={templates.data ? (active.length === 0 ? tr('No active contract type') : tr('Choose…')) : tr('Loading…')}
        helper={tr('Active contract templates (Operations → Contract Templates).')}
        error={show(templateError)}
      />
      <div className="grid grid-cols-3 gap-4">
        <TextField
          label={tr('Platform fee (%)')}
          type="number"
          required
          value={rate}
          onChange={setRate}
          helper={tr('Percent of GMV per settlement period, e.g. 7.5')}
          error={show(errors.rate)}
        />
        {!isDocument && (
          <>
            <DateTimeField label={tr('Effective from')} mode="date" required value={effectiveFrom} onChange={setEffectiveFrom} error={show(errors.effectiveFrom)} />
            <SelectField label={tr('Term')} required value={termMonths} onChange={setTermMonths} options={TERM_OPTIONS} error={show(errors.termMonths)} />
          </>
        )}
      </div>
      {isDocument ? (
        <Banner tone="info">
          {tr('This contract type is an uploaded DOCX file: effective date, term and other clauses are in the document. Fields such as')}
          {' {{BusinessName}} '}{tr('in the file are filled in automatically; the platform fee is still needed for settlements.')}
        </Banner>
      ) : (
        <TextAreaField
          label={tr('Special terms')}
          value={specialTerms}
          onChange={setSpecialTerms}
          maxLength={SPECIAL_TERMS_MAX_LENGTH}
          rows={4}
          placeholder={tr('The owner pays no platform fee for the first month.\n…')}
          helper={tr('Optional, only for this lot. One clause per line; printed in the template\'s special-terms article. Leave blank if none.')}
          error={show(specialError)}
        />
      )}
      {target.mode === 'revise' && (
        <TextAreaField
          label={tr('Reason for revision')}
          required
          value={reason}
          onChange={setReason}
          maxLength={1000}
          placeholder={tr('What changed and why?')}
          error={show(reasonError)}
        />
      )}
      <div className="flex items-center gap-2">
        <AdminButton variant="secondary" icon="file" onClick={preview} disabled={busy !== null}>
          {busy === 'preview' ? tr('Generating…') : isDocument ? tr('Download filled DOCX') : tr('Preview contract')}
        </AdminButton>
        <span className="adm-type-body-small text-(--admin-text-secondary)">
          {isDocument ? tr('Nothing is saved.') : tr('Opens in a new tab, watermarked; nothing is saved.')}
        </span>
      </div>
      {previewHtml !== null && <ContractViewer title={tr('Contract preview')} html={previewHtml} onClose={() => setPreviewHtml(null)} />}
    </AdminDialog>
  );
};

interface SignDialogProps {
  contract: LotContractDetailDto;
  onClose: () => void;
  onDone: (contract: LotContractDetailDto, title: string) => void;
}

/**
 * Ký hợp đồng = duyệt KYB (L3, design v9): tải bản scan đã ký và xác nhận đúng phiên bản đang chờ ký. AdminService gọi ParkingService
 * duyệt KYB + kích hoạt bãi – điều kiện duyệt chưa đạt (409) hoặc lỗi 503 thì hợp đồng vẫn chờ ký, thử lại an toàn.
 */
/** Các mục Admin tự kiểm trên bản scan (thay công tắc "khớp phiên bản"); khớp SignedScanChecklist của AdminService. */
const CHECKLIST: { key: string; label: string; optional?: boolean }[] = [
  { key: 'pages', label: tr('Every page of the contract is in the scan') },
  { key: 'verificationCode', label: tr('The footer shows this contract number, version and check code') },
  { key: 'signatures', label: tr('Both parties signed the signature page and initialled each page') },
  { key: 'dates', label: tr('Signing and effective dates match the terms above') },
  { key: 'seal', label: tr('Company seal is stamped (only when Party B is a company)'), optional: true },
];

export const SignContractDialog: React.FC<SignDialogProps> = ({ contract, onClose, onDone }) => {
  const current = contract.versions.find((v) => v.status === LotContractVersionStatus.Current);
  const [file, setFile] = useState<File | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const missing = CHECKLIST.filter((c) => !c.optional && !checked.includes(c.key));

  const confirm = async () => {
    setSubmitted(true);
    if (!current || !file || missing.length > 0) return;
    setSubmitting(true);
    setApiError(null);
    try {
      const saved = await adminLotContractsApi.sign(contract.id, {
        confirmedVersion: current.version,
        signedFile: file,
        checklist: checked,
        note: note.trim() || undefined,
      });
      onDone(saved, tr('Signed contract saved – approve the KYB when it is ready'));
      onClose();
    } catch (err: unknown) {
      setApiError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open
      size={640}
      title={tr('Upload signed contract')}
      description={tr('Stores the signed scan and marks the contract Signed. Approving the KYB is a separate step, so you can save the scan before the survey or rate card is ready.')}
      confirmLabel={tr('Save signed contract')}
      onClose={onClose}
      onConfirm={confirm}
      confirmDisabled={!current}
      submitting={submitting}
      error={apiError}
    >
      <DialogSummary title={`${contract.contractNumber} · ${contract.lotName}`} subtitle={tr('{0} · MST {1}', contract.businessName, contract.taxCode)} />
      {current ? (
        <DetailList>
          <DetailRow label={tr('Version')}>{`v${current.version}`}</DetailRow>
          <DetailRow label={tr('Check code')}>
            <span className="font-mono">{current.verificationCode || '—'}</span>
          </DetailRow>
          <DetailRow label={tr('Platform fee')}>{percentText(current.commissionRate)}</DetailRow>
          <DetailRow label={tr('Term')}>{termText(current)}</DetailRow>
        </DetailList>
      ) : (
        <Banner tone="warning">{tr('No version is waiting for signature.')}</Banner>
      )}
      <UploadZone
        label={tr('Signed contract scan')}
        required
        file={file}
        onChange={setFile}
        error={submitted && !file ? tr('Upload the signed contract (PDF, JPG or PNG).') : null}
      />
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="adm-type-label mb-1 text-(--admin-text-primary)">{tr('Checked on the scan')}</legend>
        {CHECKLIST.map((item) => (
          <ToggleField
            key={item.key}
            label={item.label}
            checked={checked.includes(item.key)}
            onChange={(on) => setChecked((prev) => (on ? [...prev, item.key] : prev.filter((k) => k !== item.key)))}
          />
        ))}
      </fieldset>
      {submitted && missing.length > 0 && (
        <span className="adm-type-body-small text-(--admin-status-danger)">{tr('Check every required item on the scan.')}</span>
      )}
      <TextAreaField label={tr('Note')} value={note} onChange={setNote} maxLength={1000} placeholder={tr('How the signed copy was received, anything unusual…')} />
    </AdminDialog>
  );
};

/** L5: duyệt KYB bằng hợp đồng đã ký – KYB Approved và bãi Active (đặt chỗ được). */
export const ApproveKybDialog: React.FC<{
  contract: LotContractDetailDto;
  blockers: string[];
  onClose: () => void;
  onDone: (saved: LotContractDetailDto, title: string) => void;
}> = ({ contract, blockers, onClose, onDone }) => {
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const confirm = async () => {
    setSubmitting(true);
    setApiError(null);
    try {
      const saved = await adminLotContractsApi.approveKyb(contract.id, { note: note.trim() || undefined });
      onDone(saved, tr('KYB approved – the lot is Active'));
      onClose();
    } catch (err: unknown) {
      setApiError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open
      size={520}
      title={tr('Approve KYB and open the lot')}
      description={tr('Uses the signed contract. The KYB is approved and the lot goes live for bookings.')}
      confirmLabel={tr('Approve KYB')}
      onClose={onClose}
      onConfirm={confirm}
      confirmDisabled={blockers.length > 0}
      submitting={submitting}
      error={apiError}
    >
      <DialogSummary title={`${contract.contractNumber} · ${contract.lotName}`} subtitle={tr('{0} · MST {1}', contract.businessName, contract.taxCode)} />
      {blockers.length > 0 && <Banner tone="warning">{tr('Not ready to approve:')}{' '}{blockers.join(' ')}</Banner>}
      <TextAreaField
        label={tr('Approval note')}
        value={note}
        onChange={setNote}
        maxLength={1000}
        placeholder={tr('Anything the owner should know?')}
        helper={tr('Kept with the application and the audit log.')}
      />
    </AdminDialog>
  );
};
