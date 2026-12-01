import { BANK_ACCOUNT_NUMBER, BANK_BIN } from '@/utils/vietnamBanks';
import { tr } from '@/i18n';

export const PARTNER_BASE = '/admin/operations/partner-onboarding';

/**
 * Link bổ sung hồ sơ gửi cho đối tác (T3/T4): trang public /partner/apply/edit, mã + token nằm sau "#" nên không lên server / log
 * truy cập; trang đọc fragment rồi gửi token qua header X-Edit-Token.
 */
export const partnerEditUrl = (origin: string, link: { code: string; token: string }) =>
  `${origin}/partner/apply/edit#code=${encodeURIComponent(link.code)}&token=${encodeURIComponent(link.token)}`;

/** Kiểm tra tài khoản nhận thanh toán phía client, cùng quy tắc BankAccount của AdminService (server vẫn kiểm tra lại). */
export const bankErrors = (v: { bin: string; bankName: string; accountNumber: string; accountName: string }) => ({
  bin: BANK_BIN.test(v.bin.trim()) ? null : tr('Bank BIN must be 6 digits.'),
  bankName: v.bankName.trim() ? null : tr('Bank name is required.'),
  accountNumber: BANK_ACCOUNT_NUMBER.test(v.accountNumber.trim()) ? null : tr('Account number must be 6–30 digits.'),
  accountName: v.accountName.trim() ? null : tr('Account name is required.'),
});
