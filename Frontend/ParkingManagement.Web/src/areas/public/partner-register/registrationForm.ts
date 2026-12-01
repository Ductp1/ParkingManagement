import {
  PARTNER_DOCUMENT_LIMITS as LIMITS,
  type PartnerBusinessType,
  type PartnerDocumentFiles,
  type PartnerDocumentKind,
  type PartnerRegistrationFields,
} from '@/api/partnerRegistrationApi';
import { isAdultBirthDate, isCitizenId, isResidence } from '@/utils/representativeIdentity';
import { bankAccountProblems, type BankAccountValue } from '@/utils/vietnamBanks';

/**
 * US-053 – logic thuần của wizard "Đăng ký trở thành đối tác" (Figma Partner Registration 221:139…221:161).
 * Luật kiểm tra khớp SubmitPartnerApplicationUseCase + PartnerDocumentRules (AdminService): client báo lỗi sớm, server vẫn là chuẩn.
 * Figma tách địa chỉ (tỉnh / phường / số nhà) và giờ mở – đóng cửa nhưng API chỉ có một chuỗi → FE ghép khi gửi (toSubmitFields).
 */

export type StepId = 1 | 2 | 3 | 4 | 5 | 6;

/** Bước "Người đại diện" tách khỏi bước Doanh nghiệp (plan quét QR CCCD): tải ảnh CCCD là đọc QR và điền sẵn thông tin. */
export const STEPS: ReadonlyArray<{ id: StepId; title: string; description: string }> = [
  { id: 1, title: 'Người đăng ký', description: 'Cho chúng tôi biết cách liên hệ với Bạn.' },
  { id: 2, title: 'Doanh nghiệp / hộ kinh doanh', description: 'Điền thông tin pháp lý để ParkMaster thẩm định hồ sơ.' },
  { id: 3, title: 'Người đại diện', description: 'Tải ảnh CCCD hai mặt – thông tin trên mã QR được điền sẵn để Bạn kiểm tra.' },
  { id: 4, title: 'Bãi đỗ dự kiến', description: 'Giới thiệu bãi đỗ chính mà Bạn dự kiến hợp tác.' },
  { id: 5, title: 'Giấy tờ pháp lý', description: 'Tải lên giấy tờ rõ nét và còn hiệu lực.' },
  { id: 6, title: 'Xem lại & gửi', description: 'Kiểm tra thông tin và xác nhận trước khi gửi hồ sơ.' },
];

export const REVIEW_STEP: StepId = 6;

export interface AddressParts {
  province: string;
  ward: string;
  street: string;
}

/** Chỉ gồm trường chữ / số – đây cũng là nội dung bản nháp (không có file, không có ảnh CCCD). */
export interface RegistrationForm {
  fullName: string;
  position: string;
  email: string;
  phone: string;
  businessType: PartnerBusinessType;
  taxCode: string;
  businessName: string;
  businessAddress: AddressParts;
  legalRepresentativeName: string;
  legalRepresentativePosition: string;
  /** Không lưu vào bản nháp (registrationDraft). */
  legalRepresentativeIdNumber: string;
  legalRepresentativeDateOfBirth: string;
  /** Thông tin thẻ CCCD – không lưu vào bản nháp. Ngày dạng yyyy-MM-dd. */
  legalRepresentativeAddress: string;
  legalRepresentativeIdIssueDate: string;
  legalRepresentativeIdIssuePlace: string;
  legalRepresentativeIdExpiryDate: string;
  /** true khi người dùng tự sửa hạn thẻ → không tính lại nữa. */
  legalRepresentativeIdExpiryEdited: boolean;
  legalRepresentativeGender: string;
  payoutBankBin: string;
  payoutBankName: string;
  /** Không lưu vào bản nháp (registrationDraft). */
  payoutBankAccountNumber: string;
  payoutBankAccountName: string;
  lotCount: number;
  lotSameAsBusiness: boolean;
  lotAddress: AddressParts;
  openTime: string;
  closeTime: string;
  open24h: boolean;
  estimatedCarSlots: string;
  estimatedMotorbikeSlots: string;
  consentAccepted: boolean;
}

const EMPTY_ADDRESS: AddressParts = { province: '', ward: '', street: '' };

export const createEmptyForm = (): RegistrationForm => ({
  fullName: '',
  position: '',
  email: '',
  phone: '',
  businessType: 'Company',
  taxCode: '',
  businessName: '',
  businessAddress: { ...EMPTY_ADDRESS },
  legalRepresentativeName: '',
  legalRepresentativePosition: '',
  legalRepresentativeIdNumber: '',
  legalRepresentativeDateOfBirth: '',
  legalRepresentativeAddress: '',
  legalRepresentativeIdIssueDate: '',
  legalRepresentativeIdIssuePlace: '',
  legalRepresentativeIdExpiryDate: '',
  legalRepresentativeIdExpiryEdited: false,
  legalRepresentativeGender: '',
  payoutBankBin: '',
  payoutBankName: '',
  payoutBankAccountNumber: '',
  payoutBankAccountName: '',
  lotCount: 1,
  lotSameAsBusiness: false,
  lotAddress: { ...EMPTY_ADDRESS },
  openTime: '',
  closeTime: '',
  open24h: false,
  estimatedCarSlots: '',
  estimatedMotorbikeSlots: '',
  consentAccepted: false,
});

export const EMPTY_FILES: PartnerDocumentFiles = { businessLicense: [], lotLegalProof: [], idCardFront: [], idCardBack: [], other: [] };

/** Khoá lỗi = id của ô nhập (input id = `pr-${key}`), để summary nhảy đúng chỗ và gắn aria-describedby. */
export type FieldKey =
  | 'fullName'
  | 'position'
  | 'email'
  | 'phone'
  | 'businessType'
  | 'taxCode'
  | 'businessName'
  | 'businessAddress'
  | 'legalRepresentativeName'
  | 'legalRepresentativePosition'
  | 'legalRepresentativeIdNumber'
  | 'legalRepresentativeDateOfBirth'
  | 'legalRepresentativeAddress'
  | 'legalRepresentativeIdIssueDate'
  | 'legalRepresentativeIdIssuePlace'
  | 'legalRepresentativeIdExpiryDate'
  | 'legalRepresentativeGender'
  | 'payoutBank'
  | 'payoutBankAccountNumber'
  | 'payoutBankAccountName'
  | 'lotCount'
  | 'lotAddress'
  | 'operatingHours'
  | 'estimatedCarSlots'
  | 'estimatedMotorbikeSlots'
  | `doc-${PartnerDocumentKind}`
  | 'documents'
  | 'consentAccepted';

export type FieldErrors = Partial<Record<FieldKey, string>>;

export const FIELD_STEP: Record<FieldKey, StepId> = {
  fullName: 1,
  position: 1,
  email: 1,
  phone: 1,
  businessType: 2,
  taxCode: 2,
  businessName: 2,
  businessAddress: 2,
  payoutBank: 2,
  payoutBankAccountNumber: 2,
  payoutBankAccountName: 2,
  legalRepresentativeName: 3,
  legalRepresentativePosition: 3,
  legalRepresentativeIdNumber: 3,
  legalRepresentativeDateOfBirth: 3,
  legalRepresentativeAddress: 3,
  legalRepresentativeIdIssueDate: 3,
  legalRepresentativeIdIssuePlace: 3,
  legalRepresentativeIdExpiryDate: 3,
  legalRepresentativeGender: 3,
  'doc-idCardFront': 3,
  'doc-idCardBack': 3,
  lotCount: 4,
  lotAddress: 4,
  operatingHours: 4,
  estimatedCarSlots: 4,
  estimatedMotorbikeSlots: 4,
  'doc-businessLicense': 5,
  'doc-lotLegalProof': 5,
  'doc-other': 5,
  documents: 5,
  consentAccepted: 6,
};

/** Lựa chọn "Chức vụ"; chữ ngoài danh sách (kể cả nháp / hồ sơ cũ) hiện dưới "Khác". Server chỉ nhận chuỗi. */
export const APPLICANT_POSITIONS = ['Chủ hộ kinh doanh', 'Chủ doanh nghiệp', 'Giám đốc', 'Phó Giám đốc', 'Quản lý bãi', 'Người được ủy quyền'];
export const REPRESENTATIVE_POSITIONS = APPLICANT_POSITIONS.filter((p) => p !== 'Quản lý bãi' && p !== 'Người được ủy quyền');

/** Nhãn đổi theo loại hình (Figma 3 business / 3b household). */
export const businessLabels = (type: PartnerBusinessType) =>
  type === 'HouseholdBusiness'
    ? { name: 'Tên hộ kinh doanh', representative: 'Chủ hộ kinh doanh', typeName: 'Hộ kinh doanh' }
    : { name: 'Tên doanh nghiệp', representative: 'Người đại diện pháp luật', typeName: 'Doanh nghiệp' };

/** Nhãn dùng trong summary lỗi (Figma 7: link tới từng mục cần sửa). */
export const fieldLabel = (key: FieldKey, type: PartnerBusinessType): string => {
  const labels = businessLabels(type);
  const doc = DOCUMENTS.find((d) => `doc-${d.kind}` === key);
  if (doc) return doc.label;
  const map: Record<string, string> = {
    fullName: 'Họ và tên',
    position: 'Chức vụ',
    email: 'Email',
    phone: 'Số điện thoại',
    businessType: 'Loại hình',
    taxCode: 'Mã số thuế',
    businessName: labels.name,
    businessAddress: 'Địa chỉ trụ sở',
    legalRepresentativeName: labels.representative,
    legalRepresentativePosition: 'Chức vụ người đại diện',
    legalRepresentativeIdNumber: 'Số CCCD người đại diện',
    legalRepresentativeDateOfBirth: 'Ngày sinh người đại diện',
    legalRepresentativeAddress: 'Nơi thường trú',
    legalRepresentativeIdIssueDate: 'Ngày cấp CCCD',
    legalRepresentativeIdIssuePlace: 'Nơi cấp CCCD',
    legalRepresentativeIdExpiryDate: 'Có giá trị đến',
    legalRepresentativeGender: 'Giới tính',
    payoutBank: 'Ngân hàng',
    payoutBankAccountNumber: 'Số tài khoản',
    payoutBankAccountName: 'Tên chủ tài khoản',
    lotCount: 'Số bãi',
    lotAddress: 'Địa chỉ bãi chính',
    operatingHours: 'Giờ hoạt động',
    estimatedCarSlots: 'Ô tô',
    estimatedMotorbikeSlots: 'Xe máy',
    documents: 'Giấy tờ pháp lý',
    consentAccepted: 'Xác nhận thông tin',
  };
  return map[key] ?? key;
};

// ---------- Giấy tờ (PartnerDocumentRules) ----------

export interface DocumentSpec {
  kind: PartnerDocumentKind;
  label: string;
  hint: string;
  required: boolean;
  /** CCCD: đúng 1 ảnh JPG / PNG mỗi mặt. */
  imageOnly: boolean;
  /** Label BE dùng trong message lỗi (PartnerDocumentRules.Label) – để map lỗi 400 về đúng ô. */
  serverLabel: string;
}

export const DOCUMENTS: ReadonlyArray<DocumentSpec> = [
  { kind: 'businessLicense', label: 'Giấy đăng ký kinh doanh', hint: 'Giấy chứng nhận đăng ký doanh nghiệp hoặc hộ kinh doanh', required: true, imageOnly: false, serverLabel: 'Giấy đăng ký kinh doanh' },
  { kind: 'lotLegalProof', label: 'Giấy tờ pháp lý mặt bằng', hint: 'Sổ đỏ, hợp đồng thuê mặt bằng…', required: true, imageOnly: false, serverLabel: 'Giấy tờ pháp lý mặt bằng bãi' },
  { kind: 'idCardFront', label: 'CCCD người đại diện – mặt trước', hint: '1 ảnh JPG/PNG', required: true, imageOnly: true, serverLabel: 'Ảnh CCCD mặt trước' },
  { kind: 'idCardBack', label: 'CCCD người đại diện – mặt sau', hint: '1 ảnh JPG/PNG', required: true, imageOnly: true, serverLabel: 'Ảnh CCCD mặt sau' },
  { kind: 'other', label: 'Giấy tờ khác', hint: 'Chứng nhận PCCC, giấy phép liên quan…', required: false, imageOnly: false, serverLabel: 'Giấy tờ khác' },
];

const IMAGE_EXT = /\.(jpe?g|png)$/i;
const ANY_EXT = /\.(pdf|jpe?g|png)$/i;

export const isImageFile = (file: File) => IMAGE_EXT.test(file.name);

export const fileTypeLabel = (file: File) => (/\.pdf$/i.test(file.name) ? 'PDF' : /\.png$/i.test(file.name) ? 'PNG' : 'JPG');

/** "2,4 MB" / "320 KB" – định dạng số kiểu Việt Nam. */
export const formatBytes = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('vi-VN')} KB`;

export const usedMegabytes = (bytes: number) => (bytes / 1024 / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 });

export const allFiles = (files: PartnerDocumentFiles) => Object.values(files).flat();

/**
 * Kiểm tra file vừa chọn cho một ô. `replacing` = file đang được thay (không tính vào giới hạn).
 * Trả về message lỗi hoặc null. Server còn kiểm tra magic bytes; client chỉ xem đuôi file.
 */
export const checkFile = (spec: DocumentSpec, file: File, files: PartnerDocumentFiles, replacing?: File): string | null => {
  if (spec.imageOnly ? !IMAGE_EXT.test(file.name) : !ANY_EXT.test(file.name))
    return spec.imageOnly ? 'Chỉ nhận ảnh JPG hoặc PNG' : 'Chỉ nhận file PDF, JPG hoặc PNG';
  if (file.size === 0) return 'File rỗng';
  if (file.size > LIMITS.maxFileBytes) return 'File vượt quá 10 MB';
  const others = allFiles(files).filter((f) => f !== replacing);
  // CCCD chọn lại = thay ảnh cũ của chính ô đó.
  const kept = spec.imageOnly ? others.filter((f) => !files[spec.kind].includes(f)) : others;
  if (kept.length + 1 > LIMITS.maxFiles) return `Tối đa ${LIMITS.maxFiles} file giấy tờ cho mỗi hồ sơ`;
  if (kept.reduce((s, f) => s + f.size, 0) + file.size > LIMITS.maxTotalBytes) return 'Tổng dung lượng giấy tờ tối đa 25 MB';
  return null;
};

/**
 * Áp một lần chọn file cho một ô giấy tờ: trả bộ file mới và (nếu có) lỗi đầu tiên. CCCD chọn lại = thay ảnh cũ; ô nhiều file thì thêm vào
 * hoặc thay đúng file `replacing`.
 */
export const applyPick = (
  files: PartnerDocumentFiles,
  spec: DocumentSpec,
  picked: File[],
  replacing?: File
): { files: PartnerDocumentFiles; problem: string | null } => {
  const next: PartnerDocumentFiles = { ...files, [spec.kind]: [...files[spec.kind]] };
  let problem: string | null = null;
  let target = replacing;
  picked.forEach((file) => {
    const err = checkFile(spec, file, next, target);
    if (err) {
      problem ??= picked.length > 1 ? `${file.name}: ${err}` : err;
      return;
    }
    if (spec.imageOnly) next[spec.kind] = [file];
    else if (target) {
      const replaced = target;
      next[spec.kind] = next[spec.kind].map((f) => (f === replaced ? file : f));
      target = undefined;
    } else next[spec.kind] = [...next[spec.kind], file];
  });
  return { files: next, problem };
};

// ---------- Chuẩn hoá & ghép payload ----------

const PHONE = /^(\+84|0)\d{9,10}$/;
const TAX_CODE = /^\d{10}(-?\d{3})?$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const normalizePhone = (value: string) => value.replace(/[\s.-]/g, '');

/** Q1 (An duyệt): BE nhận `10 số` hoặc `10 số-3 số`; người dùng gõ 13 số liền thì FE chèn dấu gạch trước khi gửi. */
export const normalizeTaxCode = (value: string) => {
  const text = value.replace(/\s/g, '');
  return /^\d{13}$/.test(text) ? `${text.slice(0, 10)}-${text.slice(10)}` : text;
};

/** "118 Nguyễn Thị Minh Khai, Phường Bến Thành, TP. Hồ Chí Minh" – thứ tự số nhà → phường → tỉnh. */
export const composeAddress = (a: AddressParts) => [a.street, a.ward, a.province].map((p) => p.trim()).filter(Boolean).join(', ');

/** "24/7" hoặc "06:00-22:00"; không nhập gì thì rỗng (BE: optional, tối đa 100 ký tự). */
export const composeOperatingHours = (form: Pick<RegistrationForm, 'open24h' | 'openTime' | 'closeTime'>) =>
  form.open24h ? '24/7' : form.openTime && form.closeTime ? `${form.openTime}-${form.closeTime}` : '';

const FOLLOWS_APPLICANT = [
  ['fullName', 'legalRepresentativeName'],
  ['position', 'legalRepresentativePosition'],
] as const;

/**
 * Người khai mặc định là người đại diện: họ tên / chức vụ người đại diện đi theo bước 1 cho tới khi được sửa khác
 * (gõ tay hoặc đọc từ CCCD).
 */
export const applyFormPatch = (form: RegistrationForm, patch: Partial<RegistrationForm>): RegistrationForm => {
  const next = { ...form, ...patch };
  for (const [applicant, representative] of FOLLOWS_APPLICANT)
    if (applicant in patch && form[representative] === form[applicant]) next[representative] = next[applicant];
  return next;
};

/** "Trùng địa chỉ trụ sở" → lấy địa chỉ ở bước 2; địa chỉ bãi gõ riêng vẫn giữ để bỏ chọn là có lại. */
export const lotAddressOf = (form: RegistrationForm) => (form.lotSameAsBusiness ? form.businessAddress : form.lotAddress);

export const bankOf = (form: RegistrationForm): BankAccountValue => ({
  bin: form.payoutBankBin,
  name: form.payoutBankName,
  accountNumber: form.payoutBankAccountNumber,
  accountName: form.payoutBankAccountName,
});

export const toSubmitFields = (form: RegistrationForm): PartnerRegistrationFields => {
  const rep = { name: form.legalRepresentativeName, position: form.legalRepresentativePosition };
  return {
    fullName: form.fullName.trim(),
    position: form.position.trim(),
    email: form.email.trim(),
    phone: normalizePhone(form.phone.trim()),
    businessType: form.businessType,
    businessName: form.businessName.trim(),
    taxCode: normalizeTaxCode(form.taxCode),
    businessAddress: composeAddress(form.businessAddress),
    legalRepresentativeName: rep.name.trim(),
    legalRepresentativePosition: rep.position.trim(),
    legalRepresentativeIdNumber: form.legalRepresentativeIdNumber.replace(/\s/g, ''),
    legalRepresentativeDateOfBirth: form.legalRepresentativeDateOfBirth,
    legalRepresentativeAddress: form.legalRepresentativeAddress.trim().replace(/\s+/g, ' '),
    legalRepresentativeIdIssueDate: form.legalRepresentativeIdIssueDate,
    legalRepresentativeIdIssuePlace: form.legalRepresentativeIdIssuePlace.trim(),
    legalRepresentativeIdExpiryDate: form.legalRepresentativeIdExpiryDate,
    legalRepresentativeGender: form.legalRepresentativeGender,
    lotCount: String(form.lotCount),
    primaryLotAddress: composeAddress(lotAddressOf(form)),
    estimatedCarSlots: form.estimatedCarSlots.trim(),
    estimatedMotorbikeSlots: form.estimatedMotorbikeSlots.trim(),
    operatingHours: composeOperatingHours(form),
    consentAccepted: form.consentAccepted,
    payoutBankBin: form.payoutBankBin,
    payoutBankName: form.payoutBankName.trim(),
    payoutBankAccountNumber: form.payoutBankAccountNumber,
    payoutBankAccountName: form.payoutBankAccountName.trim(),
  };
};

// ---------- Kiểm tra theo bước ----------

const required = (value: string, message: string, max: number, maxLabel: string): string | undefined => {
  const text = value.trim();
  if (!text) return message;
  if (text.length > max) return `${maxLabel} tối đa ${max} ký tự`;
  return undefined;
};

const optionalMax = (value: string, max: number, label: string) => (value.trim().length > max ? `${label} tối đa ${max} ký tự` : undefined);

const slots = (value: string, label: string) => {
  const text = value.trim();
  if (!text) return undefined;
  if (!/^\d+$/.test(text) || Number(text) > 10000) return `${label} phải từ 0 đến 10.000`;
  return undefined;
};

const address = (a: AddressParts, message: string, label: string) => {
  if (!a.province.trim() || !a.ward.trim() || !a.street.trim()) return message;
  if (composeAddress(a).length > 500) return `${label} tối đa 500 ký tự`;
  return undefined;
};

const clean = (errors: FieldErrors): FieldErrors =>
  Object.fromEntries(Object.entries(errors).filter(([, v]) => Boolean(v))) as FieldErrors;

export const validateStep = (step: StepId, form: RegistrationForm, files: PartnerDocumentFiles): FieldErrors => {
  const labels = businessLabels(form.businessType);
  switch (step) {
    case 1:
      return clean({
        fullName: required(form.fullName, 'Vui lòng nhập họ và tên', 200, 'Họ và tên'),
        position: optionalMax(form.position, 100, 'Chức vụ'),
        email: !form.email.trim() ? 'Vui lòng nhập email' : !EMAIL.test(form.email.trim()) || form.email.trim().length > 254 ? 'Email không hợp lệ' : undefined,
        phone: !form.phone.trim()
          ? 'Vui lòng nhập số điện thoại'
          : !PHONE.test(normalizePhone(form.phone.trim()))
            ? 'Số điện thoại không hợp lệ (ví dụ 0901234567)'
            : undefined,
      });
    case 2: {
      const bank = bankAccountProblems(bankOf(form));
      return clean({
        taxCode: !form.taxCode.trim()
          ? 'Vui lòng nhập mã số thuế'
          : !TAX_CODE.test(form.taxCode.replace(/\s/g, ''))
            ? 'Mã số thuế phải gồm 10 hoặc 13 chữ số'
            : undefined,
        businessName: required(form.businessName, `Vui lòng nhập ${labels.name.toLowerCase()}`, 200, labels.name),
        businessAddress: address(form.businessAddress, 'Vui lòng nhập đầy đủ địa chỉ trụ sở', 'Địa chỉ trụ sở'),
        payoutBank: bank.bank,
        payoutBankAccountNumber: bank.accountNumber,
        payoutBankAccountName: bank.accountName,
      });
    }
    case 3: {
      const rep = { name: form.legalRepresentativeName, position: form.legalRepresentativePosition };
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const issued = form.legalRepresentativeIdIssueDate;
      const errors: FieldErrors = clean({
        legalRepresentativeName: required(rep.name, `Vui lòng nhập ${labels.representative.toLowerCase()}`, 200, labels.representative),
        legalRepresentativePosition: optionalMax(rep.position, 100, 'Chức vụ người đại diện'),
        legalRepresentativeIdNumber: !form.legalRepresentativeIdNumber.trim()
          ? 'Vui lòng nhập số CCCD người đại diện'
          : !isCitizenId(form.legalRepresentativeIdNumber)
            ? 'Số CCCD phải gồm đúng 12 chữ số'
            : undefined,
        legalRepresentativeDateOfBirth: !form.legalRepresentativeDateOfBirth
          ? 'Vui lòng nhập ngày sinh người đại diện'
          : !isAdultBirthDate(form.legalRepresentativeDateOfBirth)
            ? 'Người đại diện phải đủ 18 tuổi'
            : undefined,
        legalRepresentativeAddress: !form.legalRepresentativeAddress.trim()
          ? 'Vui lòng nhập nơi thường trú'
          : !isResidence(form.legalRepresentativeAddress)
            ? 'Nơi thường trú phải từ 5 đến 300 ký tự'
            : undefined,
        legalRepresentativeIdIssueDate: !issued
          ? 'Vui lòng nhập ngày cấp CCCD'
          : issued > today
            ? 'Ngày cấp không được ở tương lai'
            : form.legalRepresentativeDateOfBirth && issued <= form.legalRepresentativeDateOfBirth
              ? 'Ngày cấp phải sau ngày sinh'
              : undefined,
        legalRepresentativeIdIssuePlace: required(form.legalRepresentativeIdIssuePlace, 'Vui lòng chọn nơi cấp CCCD', 200, 'Nơi cấp'),
        legalRepresentativeIdExpiryDate:
          form.legalRepresentativeIdExpiryDate && issued && form.legalRepresentativeIdExpiryDate <= issued ? 'Hạn thẻ phải sau ngày cấp' : undefined,
      });
      DOCUMENTS.filter((d) => d.imageOnly).forEach((d) => {
        if (files[d.kind].length === 0) errors[`doc-${d.kind}`] = `Vui lòng tải lên ${d.label.charAt(0).toLowerCase()}${d.label.slice(1)}`;
      });
      return errors;
    }
    case 4:
      return clean({
        lotCount: !Number.isInteger(form.lotCount) || form.lotCount < 1 || form.lotCount > 100 ? 'Số bãi dự kiến phải từ 1 đến 100' : undefined,
        lotAddress: address(lotAddressOf(form), 'Vui lòng nhập đầy đủ địa chỉ bãi chính', 'Địa chỉ bãi chính'),
        operatingHours:
          form.open24h || (!form.openTime && !form.closeTime)
            ? undefined
            : !TIME.test(form.openTime) || !TIME.test(form.closeTime)
              ? 'Vui lòng nhập cả giờ mở cửa và đóng cửa'
              : undefined,
        estimatedCarSlots: slots(form.estimatedCarSlots, 'Số chỗ ô tô'),
        estimatedMotorbikeSlots: slots(form.estimatedMotorbikeSlots, 'Số chỗ xe máy'),
      });
    case 5: {
      const errors: FieldErrors = {};
      DOCUMENTS.filter((d) => !d.imageOnly).forEach((d) => {
        if (d.required && files[d.kind].length === 0) errors[`doc-${d.kind}`] = `Vui lòng tải lên ${d.label.charAt(0).toLowerCase()}${d.label.slice(1)}`;
      });
      return errors;
    }
    case 6:
      return clean({ consentAccepted: form.consentAccepted ? undefined : 'Vui lòng xác nhận thông tin để gửi hồ sơ' });
  }
};

export const validateAll = (form: RegistrationForm, files: PartnerDocumentFiles): FieldErrors =>
  STEPS.map((s) => s.id).reduce<FieldErrors>((acc, s) => ({ ...acc, ...validateStep(s, form, files) }), {});

// ---------- Lỗi 400 của server → ô nhập ----------

/**
 * Server ném ValidationException với một `detail` (không có key field) → map theo tiền tố message của
 * SubmitPartnerApplicationUseCase / PartnerDocumentRules. Thứ tự quan trọng ("Chức vụ người đại diện" trước "Chức vụ").
 * Message vẫn hiện nguyên văn; không map được thì hiện ở đầu bước "Xem lại & gửi".
 */
const SERVER_PREFIXES: ReadonlyArray<[string, FieldKey]> = [
  ['Họ tên người đăng ký', 'fullName'],
  ['Chức vụ người đại diện', 'legalRepresentativePosition'],
  ['Số CCCD người đại diện', 'legalRepresentativeIdNumber'],
  ['Ngày sinh người đại diện', 'legalRepresentativeDateOfBirth'],
  ['Nơi thường trú người đại diện', 'legalRepresentativeAddress'],
  ['Ngày cấp CCCD', 'legalRepresentativeIdIssueDate'],
  ['Nơi cấp CCCD', 'legalRepresentativeIdIssuePlace'],
  ['Hạn CCCD', 'legalRepresentativeIdExpiryDate'],
  ['Giới tính', 'legalRepresentativeGender'],
  ['BIN ngân hàng', 'payoutBank'],
  ['Tên ngân hàng', 'payoutBank'],
  ['Số tài khoản', 'payoutBankAccountNumber'],
  ['Tên chủ tài khoản', 'payoutBankAccountName'],
  ['Chức vụ', 'position'],
  ['Email', 'email'],
  ['Số điện thoại', 'phone'],
  ['Mã số thuế', 'taxCode'],
  ['Vui lòng chọn loại hình', 'businessType'],
  ['Tên doanh nghiệp', 'businessName'],
  ['Địa chỉ trụ sở', 'businessAddress'],
  ['Người đại diện pháp luật', 'legalRepresentativeName'],
  ['Số bãi dự kiến', 'lotCount'],
  ['Địa chỉ bãi chính', 'lotAddress'],
  ['Giờ hoạt động', 'operatingHours'],
  ['Số chỗ ô tô', 'estimatedCarSlots'],
  ['Số chỗ xe máy', 'estimatedMotorbikeSlots'],
  ['Vui lòng đồng ý', 'consentAccepted'],
  ['Tối đa', 'documents'],
  ['Tổng dung lượng', 'documents'],
];

export const mapServerError = (message: string): FieldKey | null => {
  const text = message.trim();
  const lower = text.toLowerCase();
  for (const d of DOCUMENTS) {
    const label = d.serverLabel.toLowerCase();
    if (lower.startsWith(`${label}:`) || lower === `vui lòng tải lên ${label}.`) return `doc-${d.kind}`;
  }
  const hit = SERVER_PREFIXES.find(([prefix]) => text.startsWith(prefix));
  return hit ? hit[1] : null;
};

/** "nguyen...@gmail.com" – che bớt email khi hiển thị (Figma 2 signed-in, 10 success). */
export const maskEmail = (email: string) => {
  const [local, domain] = email.split('@');
  if (!domain) return email;
  const keep = local.length <= 2 ? 1 : Math.min(6, Math.ceil(local.length / 2));
  return `${local.slice(0, keep)}...@${domain}`;
};
