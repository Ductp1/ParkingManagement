import React, { useState } from 'react';
import { tr } from '@/i18n';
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
      title={tr('New partner application')}
      description={tr('Enter an application received by phone. It starts as Submitted and is reviewed like one sent from the public form.')}
      confirmLabel={tr('Create application')}
      onClose={close}
      onConfirm={confirm}
      submitting={submitting}
      error={apiError}
    >
      <Section title={tr('Contact')}>
        <Row>
          {text('fullName', tr('Contact name'), { required: true, maxLength: 200 })}
          {text('position', tr('Position'), { maxLength: 100, placeholder: tr('Director') })}
        </Row>
        <Row>
          {text('email', tr('Email'), { required: true, type: 'email', maxLength: 254, placeholder: tr('minh@example.vn') })}
          {text('phone', tr('Phone'), { required: true, maxLength: 20, placeholder: '0901 234 567' })}
        </Row>
      </Section>

      <Section title={tr('Business')}>
        <Row>
          <SelectField
            label={tr('Business type')}
            required
            value={form.businessType}
            options={BUSINESS_TYPE_OPTIONS}
            onChange={(v) => set('businessType')(v as PartnerIntakeForm['businessType'])}
            error={error('businessType')}
          />
          {text('taxCode', tr('Tax code'), { required: true, maxLength: 20, placeholder: '0312345678', helper: tr('10 digits, 10-3 for a branch, or 12 for an individual.') })}
        </Row>
        {text('businessName', tr('Business name'), { required: true, maxLength: 300 })}
        {text('businessAddress', tr('Business address'), { required: true, maxLength: 300 })}
        <Row>
          {text('legalRepresentativeName', tr('Legal representative'), { required: true, maxLength: 200 })}
          {text('legalRepresentativePosition', tr('Representative position'), { maxLength: 100 })}
        </Row>
        <Row>
          {text('legalRepresentativeIdNumber', tr('Representative ID number'), { maxLength: 14, helper: tr('Optional on a phone intake. 12 digits.') })}
          {text('legalRepresentativeDateOfBirth', tr('Representative date of birth'), { type: 'date' })}
        </Row>
        {text('legalRepresentativeAddress', tr('Representative permanent residence'), { maxLength: 300, helper: tr('Optional on a phone intake.') })}
        <Row>
          {text('legalRepresentativeIdIssueDate', tr('ID card issue date'), { type: 'date' })}
          {text('legalRepresentativeIdIssuePlace', tr('ID card issued by'), { maxLength: 200, placeholder: 'Bộ Công an' })}
        </Row>
      </Section>

      <Section title={tr('Expected scale')}>
        <p className="adm-type-body-small m-0 text-(--admin-text-secondary)">
          {tr('For screening only. The owner declares each lot and submits its KYB after activating the account; each lot gets its own contract.')}
        </p>
        <Row>
          {text('lotCount', tr('Expected number of lots'), { required: true, type: 'number', suffix: tr('lots') })}
          {text('primaryLotAddress', tr('Area / main lot address'), { required: true, maxLength: 300, placeholder: tr('District 1, HCMC') })}
        </Row>
        <Row>
          {text('estimatedCarSlots', tr('Car spots (total)'), { type: 'number', suffix: tr('spots') })}
          {text('estimatedMotorbikeSlots', tr('Motorbike spots (total)'), { type: 'number', suffix: tr('spots') })}
        </Row>
      </Section>

      <Section title={tr('Consent and call note')}>
        <div className="flex flex-col gap-1">
          <ToggleField label={tr('The partner agreed on the call to ParkMaster processing this data (Personal Data Protection Law 91/2025/QH15, Decree 356/2025)')} checked={form.consentAccepted} onChange={set('consentAccepted')} />
          {error('consentAccepted') && (
            <span role="alert" className="adm-type-body-small text-(--admin-status-danger)">
              {error('consentAccepted')}
            </span>
          )}
        </div>
        <TextAreaField
          label={tr('Call note')}
          value={form.intakeNote}
          onChange={set('intakeNote')}
          maxLength={MAX_INTAKE_NOTE}
          rows={3}
          placeholder={tr('For example: hotline call on 13/11, asked for a site visit next week.')}
          helper={tr('Saved in the audit log with your name.')}
          error={error('intakeNote')}
        />
      </Section>
    </AdminDialog>
  );
};
