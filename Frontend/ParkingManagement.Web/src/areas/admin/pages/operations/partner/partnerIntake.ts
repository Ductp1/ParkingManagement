import type { AdminCreatePartnerApplicationRequest, PartnerBusinessType } from '@/types/adminPartnerOnboarding';
import { tr } from '@/i18n';
import { isAdultBirthDate, isCitizenId } from '@/utils/representativeIdentity';

/**
 * US-116 T1 – Admin nhập hồ sơ đối tác nhận qua điện thoại. Kiểm tra phía client cùng quy tắc với
 * AdminService PartnerApplicationInput (server vẫn kiểm tra lại và trả message riêng).
 */
export interface PartnerIntakeForm {
  fullName: string;
  email: string;
  phone: string;
  position: string;
  businessType: PartnerBusinessType | '';
  businessName: string;
  taxCode: string;
  businessAddress: string;
  legalRepresentativeName: string;
  legalRepresentativePosition: string;
  legalRepresentativeIdNumber: string;
  legalRepresentativeDateOfBirth: string;
  legalRepresentativeAddress: string;
  legalRepresentativeIdIssueDate: string;
  legalRepresentativeIdIssuePlace: string;
  lotCount: string;
  primaryLotAddress: string;
  estimatedCarSlots: string;
  estimatedMotorbikeSlots: string;
  operatingHours: string;
  consentAccepted: boolean;
  intakeNote: string;
}

export type PartnerIntakeErrors = Partial<Record<keyof PartnerIntakeForm, string>>;

export const MAX_LOTS = 100;
export const MAX_SLOTS = 10_000;
export const MAX_INTAKE_NOTE = 1000;

export const BUSINESS_TYPE_OPTIONS: Array<{ value: PartnerBusinessType; label: string }> = [
  { value: 'Company', label: tr('Company') },
  { value: 'HouseholdBusiness', label: tr('Household business') },
];

export const emptyIntake = (): PartnerIntakeForm => ({
  fullName: '',
  email: '',
  phone: '',
  position: '',
  businessType: '',
  businessName: '',
  taxCode: '',
  businessAddress: '',
  legalRepresentativeName: '',
  legalRepresentativePosition: '',
  legalRepresentativeIdNumber: '',
  legalRepresentativeDateOfBirth: '',
  legalRepresentativeAddress: '',
  legalRepresentativeIdIssueDate: '',
  legalRepresentativeIdIssuePlace: '',
  lotCount: '1',
  primaryLotAddress: '',
  estimatedCarSlots: '',
  estimatedMotorbikeSlots: '',
  operatingHours: '',
  consentAccepted: false,
  intakeNote: '',
});

/** "+84 901.234.567" → "0901234567" (giống server). */
export const normalizePhone = (phone: string): string => {
  let digits = phone.replace(/[^\d+]/g, '');
  if (digits.startsWith('+84')) digits = `0${digits.slice(3)}`;
  else if (digits.startsWith('84') && digits.length === 11) digits = `0${digits.slice(2)}`;
  return digits.replace(/\+/g, '');
};

const normalizeTaxCode = (taxCode: string) => taxCode.replace(/\s/g, '');

const lengthError = (value: string, label: string, min: number, max: number) => {
  const n = value.trim().length;
  return n < min || n > max ? tr('{0} must be {1}–{2} characters.', label, min, max) : null;
};

const optionalMax = (value: string, label: string, max: number) => (value.trim().length > max ? tr('{0} must be at most {1} characters.', label, max) : null);

/** Ô số tùy chọn: rỗng = null; không phải số nguyên trong [0, MAX_SLOTS] → lỗi. */
const slotsError = (value: string, label: string) => {
  if (value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n <= MAX_SLOTS ? null : tr('{0} must be a whole number from 0 to {1}.', label, MAX_SLOTS.toLocaleString('vi-VN'));
};

export const intakeErrors = (f: PartnerIntakeForm): PartnerIntakeErrors => {
  const lots = Number(f.lotCount);
  const errors: PartnerIntakeErrors = {
    fullName: lengthError(f.fullName, tr('Contact name'), 2, 200) ?? undefined,
    email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim()) && f.email.trim().length <= 254 ? undefined : tr('Enter a valid email address.'),
    phone: /^0\d{9,10}$/.test(normalizePhone(f.phone)) ? undefined : tr('Enter a Vietnamese phone number, e.g. 0901 234 567.'),
    position: optionalMax(f.position, tr('Position'), 100) ?? undefined,
    businessType: f.businessType ? undefined : tr('Choose the business type.'),
    businessName: lengthError(f.businessName, tr('Business name'), 2, 300) ?? undefined,
    taxCode: /^(\d{10}(-\d{3})?|\d{12})$/.test(normalizeTaxCode(f.taxCode))
      ? undefined
      : tr('Tax code must be 10 digits, 10-3 digits (branch) or 12 digits (individual).'),
    businessAddress: lengthError(f.businessAddress, tr('Business address'), 5, 300) ?? undefined,
    legalRepresentativeName: lengthError(f.legalRepresentativeName, tr('Legal representative'), 2, 200) ?? undefined,
    legalRepresentativePosition: optionalMax(f.legalRepresentativePosition, tr('Position'), 100) ?? undefined,
    legalRepresentativeIdNumber:
      !f.legalRepresentativeIdNumber.trim() || isCitizenId(f.legalRepresentativeIdNumber) ? undefined : tr('ID number must be 12 digits.'),
    legalRepresentativeDateOfBirth:
      !f.legalRepresentativeDateOfBirth || isAdultBirthDate(f.legalRepresentativeDateOfBirth) ? undefined : tr('The representative must be at least 18.'),
    lotCount: Number.isInteger(lots) && lots >= 1 && lots <= MAX_LOTS ? undefined : tr('Expected number of lots must be 1–{0}.', MAX_LOTS),
    primaryLotAddress: lengthError(f.primaryLotAddress, tr('Area / main lot address'), 5, 300) ?? undefined,
    estimatedCarSlots: slotsError(f.estimatedCarSlots, tr('Car spots')) ?? undefined,
    estimatedMotorbikeSlots: slotsError(f.estimatedMotorbikeSlots, tr('Motorbike spots')) ?? undefined,
    operatingHours: optionalMax(f.operatingHours, tr('Opening hours'), 100) ?? undefined,
    consentAccepted: f.consentAccepted ? undefined : tr('Confirm the partner agreed to data processing on the call.'),
    intakeNote: optionalMax(f.intakeNote, tr('Call note'), MAX_INTAKE_NOTE) ?? undefined,
  };
  return Object.fromEntries(Object.entries(errors).filter(([, v]) => v)) as PartnerIntakeErrors;
};

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());
const numberOrNull = (value: string) => (value.trim() === '' ? null : Number(value));

/** Form đã hợp lệ → body POST /api/v1/admin/partner-applications. */
export const toCreateRequest = (f: PartnerIntakeForm): AdminCreatePartnerApplicationRequest => ({
  fullName: f.fullName.trim(),
  email: f.email.trim().toLowerCase(),
  phone: normalizePhone(f.phone),
  position: orNull(f.position),
  businessType: f.businessType as PartnerBusinessType,
  businessName: f.businessName.trim(),
  taxCode: normalizeTaxCode(f.taxCode),
  businessAddress: f.businessAddress.trim(),
  legalRepresentativeName: f.legalRepresentativeName.trim(),
  legalRepresentativePosition: orNull(f.legalRepresentativePosition),
  legalRepresentativeIdNumber: orNull(f.legalRepresentativeIdNumber.replace(/\s/g, '')),
  legalRepresentativeDateOfBirth: orNull(f.legalRepresentativeDateOfBirth),
  // Nhập hộ qua điện thoại: thông tin thẻ tùy chọn; không nhập ô nào thì không gửi.
  representativeCard:
    f.legalRepresentativeAddress.trim() || f.legalRepresentativeIdIssueDate || f.legalRepresentativeIdIssuePlace.trim()
      ? {
          address: orNull(f.legalRepresentativeAddress),
          issueDate: orNull(f.legalRepresentativeIdIssueDate),
          issuePlace: orNull(f.legalRepresentativeIdIssuePlace),
        }
      : null,
  lotCount: Number(f.lotCount),
  primaryLotAddress: f.primaryLotAddress.trim(),
  estimatedCarSlots: numberOrNull(f.estimatedCarSlots),
  estimatedMotorbikeSlots: numberOrNull(f.estimatedMotorbikeSlots),
  operatingHours: orNull(f.operatingHours),
  consentAccepted: f.consentAccepted,
  intakeNote: orNull(f.intakeNote),
});
