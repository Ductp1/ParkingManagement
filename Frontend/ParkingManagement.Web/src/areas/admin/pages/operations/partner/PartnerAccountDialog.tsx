import React, { useState } from 'react';
import { adminPartnerOnboardingApi } from '@/api/adminPartnerOnboardingApi';
import type { PartnerApplicationDetailDto } from '@/types/adminPartnerOnboarding';
import { AdminDialog, DialogSummary } from '../../../components/AdminDialog';
import { SelectField, TextField } from '../../../components/FormFields';
import { bankErrors } from './partnerFormat';
import { isListedBank, VIETNAM_BANKS } from '@/utils/vietnamBanks';

interface IssueAccountDialogProps {
  app: PartnerApplicationDetailDto;
  onClose: () => void;
  onDone: (title: string) => void;
}

/**
 * Create owner account (A9, T6): không ký hợp đồng ở bước này – hợp đồng lập theo từng bãi sau khi KYB được duyệt.
 * Tài khoản nhận thanh toán (in vào Phụ lục 02 của hợp đồng bãi) điền sẵn từ đối tác khai, Admin kiểm tra và sửa được.
 * UserService lỗi (503) thì hồ sơ giữ nguyên, thử lại an toàn.
 */
export const IssueAccountDialog: React.FC<IssueAccountDialogProps> = ({ app, onClose, onDone }) => {
  // Chốt dữ liệu + phiên bản lúc mở hộp thoại: hồ sơ đổi sau đó thì server trả 409.
  const [opened] = useState(() => ({ bank: app.payoutBank, rowVersion: app.rowVersion ?? null }));
  const [bin, setBin] = useState(opened.bank?.bin ?? '');
  const [bankName, setBankName] = useState(opened.bank?.name ?? '');
  const [accountNumber, setAccountNumber] = useState(opened.bank?.accountNumber ?? '');
  const [accountName, setAccountName] = useState(opened.bank?.accountName ?? '');
  const [otherBank, setOtherBank] = useState(() => Boolean(opened.bank) && !isListedBank(opened.bank!));
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const errors = bankErrors({ bin, bankName, accountNumber, accountName });
  const show = (message: string | null) => (submitted ? message : null);

  const confirm = async () => {
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    setSubmitting(true);
    setApiError(null);
    try {
      await adminPartnerOnboardingApi.issueAccount(app.id, {
        bank: { bin: bin.trim(), name: bankName.trim(), accountNumber: accountNumber.trim(), accountName: accountName.trim() },
        rowVersion: opened.rowVersion,
      });
      onDone('Owner account issued');
      onClose();
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open
      size={640}
      title="Create owner account"
      description="The owner account is created and the activation link is emailed. Each lot gets its own contract after its KYB is approved."
      confirmLabel="Create owner account"
      onClose={onClose}
      onConfirm={confirm}
      submitting={submitting}
      error={apiError}
    >
      <DialogSummary title={`${app.code} · ${app.businessName}`} subtitle={`MST ${app.taxCode} · ${app.email}`} />
      {opened.bank && (
        <p className="adm-type-body-regular-12 m-0 text-(--admin-text-secondary)">
          Pre-filled from the applicant — check it against the legal documents before creating the account.
        </p>
      )}
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <SelectField
            label="Bank"
            required
            value={otherBank ? 'other' : bin}
            onChange={(value) => {
              const bank = VIETNAM_BANKS.find((b) => b.bin === value);
              setOtherBank(value === 'other');
              setBin(bank?.bin ?? '');
              setBankName(bank?.name ?? '');
            }}
            options={[...VIETNAM_BANKS.map((b) => ({ value: b.bin, label: b.name })), { value: 'other', label: 'Other bank' }]}
            placeholder="Select a bank"
            helper={!otherBank && bin ? `BIN ${bin}` : undefined}
            error={otherBank ? null : show(errors.bin ? 'Select a bank.' : null)}
          />
        </div>
        {otherBank && (
          <>
            <TextField label="Bank BIN" required value={bin} onChange={setBin} maxLength={6} error={show(errors.bin)} />
            <TextField label="Bank name" required value={bankName} onChange={setBankName} maxLength={100} error={show(errors.bankName)} />
          </>
        )}
        <TextField label="Account number" required value={accountNumber} onChange={setAccountNumber} maxLength={30} error={show(errors.accountNumber)} />
        <TextField label="Account name" required value={accountName} onChange={setAccountName} maxLength={200} error={show(errors.accountName)} />
      </div>
    </AdminDialog>
  );
};
