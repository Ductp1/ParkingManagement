import React, { useState } from 'react';
import { adminPartnerOnboardingApi } from '@/api/adminPartnerOnboardingApi';
import type { PartnerApplicationDetailDto } from '@/types/adminPartnerOnboarding';
import { AdminDialog } from '../../../components/AdminDialog';
import { SelectField, TextAreaField, TextField, ToggleField } from '../../../components/FormFields';
import {
  BUSINESS_TYPE_OPTIONS,
  MAX_INTAKE_NOTE,
  emptyIntake,
  intakeErrors,
  toCreateRequest,
  type PartnerIntakeForm,
} from './partnerIntake';

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
    <legend className="adm-type-panel-title mb-1 p-0 uppercase text-(--admin-text-secondary)">{title}</legend>
    {children}
  </fieldset>
);

const Row: React.FC<{ children: React.ReactNode }> = ({ children }) => <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>;

interface NewPartnerApplicationDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (application: PartnerApplicationDetailDto) => void;
}

/**
 * New partner application (US-116 T1): Admin nhập hồ sơ nhận qua điện thoại – cùng 4 phần với form public
 * (Contact · Business · Expected scale · Consent). Hồ sơ vào trạng thái Submitted, thẩm định như hồ sơ tự nộp.
 * Expected scale chỉ để thẩm định sơ bộ – bãi thật do chủ bãi khai báo sau khi có tài khoản (KYB → hợp đồng từng bãi).
 * Lỗi kiểm tra hiện theo từng ô sau khi rời ô hoặc bấm tạo; 400 / 409 từ server hiện nguyên văn ở cuối dialog.
 */
export const NewPartnerApplicationDialog: React.FC<NewPartnerApplicationDialogProps> = ({ open, onClose, onCreated }) => {
  const [form, setForm] = useState<PartnerIntakeForm>(emptyIntake);
  const [touched, setTouched] = useState<Partial<Record<keyof PartnerIntakeForm, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const errors = intakeErrors(form);
  const error = (key: keyof PartnerIntakeForm) => (submitted || touched[key] ? errors[key] ?? null : null);
  const set = <K extends keyof PartnerIntakeForm>(key: K) => (value: PartnerIntakeForm[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setTouched((prev) => ({ ...prev, [key]: true }));
  };

  const close = () => {
    setForm(emptyIntake());
    setTouched({});
    setSubmitted(false);
    setApiError(null);
    onClose();
  };

  const confirm = async () => {
    setSubmitted(true);
    if (Object.keys(errors).length > 0) return;
    setSubmitting(true);
    setApiError(null);
    try {
      const created = await adminPartnerOnboardingApi.create(toCreateRequest(form));
      close();
      onCreated(created);
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const text = (key: keyof PartnerIntakeForm, label: string, opts: { required?: boolean; maxLength?: number; placeholder?: string; helper?: string; type?: 'text' | 'number' | 'email' | 'date'; suffix?: string } = {}) => (
    <TextField
      label={label}
      value={String(form[key])}
      onChange={set(key) as (v: string) => void}
      error={error(key)}
      {...opts}
    />
  );

  return (
    <AdminDialog
      open={open}
      size={640}
      title="New partner application"
      description="Enter an application received by phone. It starts as Submitted and is reviewed like one sent from the public form."
      confirmLabel="Create application"
      onClose={close}
      onConfirm={confirm}
      submitting={submitting}
      error={apiError}
    >
      <Section title="Contact">
        <Row>
          {text('fullName', 'Contact name', { required: true, maxLength: 200 })}
          {text('position', 'Position', { maxLength: 100, placeholder: 'Director' })}
        </Row>
        <Row>
          {text('email', 'Email', { required: true, type: 'email', maxLength: 254, placeholder: 'minh@example.vn' })}
          {text('phone', 'Phone', { required: true, maxLength: 20, placeholder: '0901 234 567' })}
        </Row>
      </Section>

      <Section title="Business">
        <Row>
          <SelectField
            label="Business type"
            required
            value={form.businessType}
            options={BUSINESS_TYPE_OPTIONS}
            onChange={(v) => set('businessType')(v as PartnerIntakeForm['businessType'])}
            error={error('businessType')}
          />
          {text('taxCode', 'Tax code', { required: true, maxLength: 20, placeholder: '0312345678', helper: '10 digits, 10-3 for a branch, or 12 for an individual.' })}
        </Row>
        {text('businessName', 'Business name', { required: true, maxLength: 300 })}
        {text('businessAddress', 'Business address', { required: true, maxLength: 300 })}
        <Row>
          {text('legalRepresentativeName', 'Legal representative', { required: true, maxLength: 200 })}
          {text('legalRepresentativePosition', 'Representative position', { maxLength: 100 })}
        </Row>
        <Row>
          {text('legalRepresentativeIdNumber', 'Representative ID number', { maxLength: 14, helper: 'Optional on a phone intake. 12 digits.' })}
          {text('legalRepresentativeDateOfBirth', 'Representative date of birth', { type: 'date' })}
        </Row>
        {text('legalRepresentativeAddress', 'Representative permanent residence', { maxLength: 300, helper: 'Optional on a phone intake.' })}
        <Row>
          {text('legalRepresentativeIdIssueDate', 'ID card issue date', { type: 'date' })}
          {text('legalRepresentativeIdIssuePlace', 'ID card issued by', { maxLength: 200, placeholder: 'Bộ Công an' })}
        </Row>
      </Section>

      <Section title="Expected scale">
        <p className="adm-type-body-small m-0 text-(--admin-text-secondary)">
          For screening only. The owner declares each lot and submits its KYB after activating the account; each lot gets its own contract.
        </p>
        <Row>
          {text('lotCount', 'Expected number of lots', { required: true, type: 'number', suffix: 'lots' })}
          {text('primaryLotAddress', 'Area / main lot address', { required: true, maxLength: 300, placeholder: 'District 1, HCMC' })}
        </Row>
        <Row>
          {text('estimatedCarSlots', 'Car spots (total)', { type: 'number', suffix: 'spots' })}
          {text('estimatedMotorbikeSlots', 'Motorbike spots (total)', { type: 'number', suffix: 'spots' })}
        </Row>
      </Section>

      <Section title="Consent and call note">
        <div className="flex flex-col gap-1">
          <ToggleField label="The partner agreed on the call to ParkMaster processing this data (Personal Data Protection Law 91/2025/QH15, Decree 356/2025)" checked={form.consentAccepted} onChange={set('consentAccepted')} />
          {error('consentAccepted') && (
            <span role="alert" className="adm-type-body-small text-(--admin-status-danger)">
              {error('consentAccepted')}
            </span>
          )}
        </div>
        <TextAreaField
          label="Call note"
          value={form.intakeNote}
          onChange={set('intakeNote')}
          maxLength={MAX_INTAKE_NOTE}
          rows={3}
          placeholder="For example: hotline call on 13/11, asked for a site visit next week."
          helper="Saved in the audit log with your name."
          error={error('intakeNote')}
        />
      </Section>
    </AdminDialog>
  );
};
