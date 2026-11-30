import { apiClient } from './client';

/**
 * US-053 / US-116 – form public "Trở thành đối tác chủ bãi" (AdminService, KHÔNG cần đăng nhập; nếu đang đăng nhập thì hồ sơ gắn
 * với tài khoản đó).
 * Khớp Services/AdminService/AdminService.API/Controllers/PartnerRegistrationsController.cs.
 * Giấy tờ pháp lý chỉ gửi lên, không có API public đọc lại: chỉ Admin xem trong Partner Onboarding.
 */
export type PartnerBusinessType = 'Company' | 'HouseholdBusiness';

export interface PartnerRegistrationFields {
  fullName: string;
  position: string;
  email: string;
  phone: string;
  businessType: PartnerBusinessType;
  businessName: string;
  taxCode: string;
  businessAddress: string;
  legalRepresentativeName: string;
  legalRepresentativePosition: string;
  legalRepresentativeIdNumber: string;
  /** yyyy-MM-dd */
  legalRepresentativeDateOfBirth: string;
  /** Thông tin CCCD (QR hoặc nhập tay). Form công khai bắt buộc thường trú, ngày cấp, nơi cấp; link bổ sung chỉ gửi khi được yêu cầu. */
  legalRepresentativeAddress?: string;
  /** yyyy-MM-dd */
  legalRepresentativeIdIssueDate?: string;
  legalRepresentativeIdIssuePlace?: string;
  /** yyyy-MM-dd; trống = không thời hạn. */
  legalRepresentativeIdExpiryDate?: string;
  /** "Nam" / "Nữ"; trống = không khai. */
  legalRepresentativeGender?: string;
  lotCount: string;
  primaryLotAddress: string;
  estimatedCarSlots: string;
  estimatedMotorbikeSlots: string;
  operatingHours: string;
  consentAccepted: boolean;
  /** Tài khoản nhận tiền: form đăng ký bắt buộc; link bổ sung chỉ gửi khi được yêu cầu. */
  payoutBankBin?: string;
  payoutBankName?: string;
  payoutBankAccountNumber?: string;
  payoutBankAccountName?: string;
}

export type PartnerDocumentKind = 'businessLicense' | 'lotLegalProof' | 'idCardFront' | 'idCardBack' | 'other';

export type PartnerDocumentFiles = Record<PartnerDocumentKind, File[]>;

export interface PartnerApplicationReceipt {
  code: string;
  status: string;
  submittedAtUtc: string;
}

/** Giới hạn khớp PartnerDocumentRules ở backend. */
export const PARTNER_DOCUMENT_LIMITS = {
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
  maxFiles: 8,
  accept: '.pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png',
  /** CCCD mỗi mặt: đúng 1 ảnh JPG / PNG (PartnerDocumentRules.Detect). */
  acceptImage: '.jpg,.jpeg,.png,image/jpeg,image/png',
} as const;

const FILE_FIELDS: Record<PartnerDocumentKind, string> = {
  businessLicense: 'businessLicenseFiles',
  lotLegalProof: 'lotLegalProofFiles',
  idCardFront: 'idCardFrontFiles',
  idCardBack: 'idCardBackFiles',
  other: 'otherFiles',
};

/** multipart của POST partner-registrations và PUT partner-applications/{code}/resubmit: cùng tên trường chữ + các trường file. */
export const buildRegistrationForm = (fields: PartnerRegistrationFields, files: PartnerDocumentFiles): FormData => {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value === undefined) return;
    const text = typeof value === 'boolean' ? String(value) : value.trim();
    if (text !== '') form.append(key, text);
  });
  (Object.keys(FILE_FIELDS) as PartnerDocumentKind[]).forEach((kind) => {
    files[kind].forEach((file) => form.append(FILE_FIELDS[kind], file, file.name));
  });
  return form;
};

export const partnerRegistrationApi = {
  submit: async (
    fields: PartnerRegistrationFields,
    files: PartnerDocumentFiles,
    options: { onUploadProgress?: (percent: number) => void } = {}
  ): Promise<PartnerApplicationReceipt> => {
    const form = buildRegistrationForm(fields, files);
    // Ghi đè Content-Type JSON mặc định của apiClient để axios gửi multipart (trình duyệt tự thêm boundary).
    const res = await apiClient.post<PartnerApplicationReceipt>('/api/v1/admin/partner-registrations', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
      onUploadProgress: options.onUploadProgress
        ? (e) => options.onUploadProgress?.(e.total ? Math.min(100, Math.round((e.loaded / e.total) * 100)) : 0)
        : undefined,
    });
    return res.data;
  },
};
