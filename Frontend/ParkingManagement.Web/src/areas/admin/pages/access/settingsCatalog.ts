import { tr } from '@/i18n';
/**
 * Tên dễ hiểu cho cờ và tham số hệ thống. Chỉ liệt kê những mục thật sự có tác dụng:
 * cờ có màn hình đọc nó, tham số có service đọc giá trị. Mục khác vẫn nằm trong DB và API, chỉ không hiện ở đây.
 */
export interface CatalogEntry {
  name: string;
  description: string;
}

export interface SettingEntry extends CatalogEntry {
  /** Giá trị lưu trong DB → chữ hiển thị. */
  format: (value: string) => string;
  /** Gợi ý khi nhập giá trị mới. */
  hint?: string;
}

export const FEATURE_CATALOG: Record<string, CatalogEntry> = {
  FEATURE_VNPAY: { name: tr('Online payment with VNPAY'), description: tr('Drivers can pay for a booking through VNPAY.') },
  FEATURE_AI_LPR: { name: tr('Licence plate recognition'), description: tr('Gate staff can read plates with the camera.') },
};

const CYCLE_LABELS: Record<string, string> = { WEEKLY: tr('Weekly'), BIWEEKLY: tr('Every two weeks'), MONTHLY: tr('Monthly') };

const percent = (value: string): string => {
  const n = Number(value);
  return value.trim() !== '' && Number.isFinite(n) ? `${Math.round(n * 10000) / 100}%` : value;
};

export const SETTING_CATALOG: Record<string, SettingEntry> = {
  DEFAULT_COMMISSION_RATE: {
    name: tr('Default platform commission'),
    description: tr('Used for lots whose signed contract does not set its own rate.'),
    format: percent,
    hint: tr('Enter a fraction: 0.10 means 10%.'),
  },
  SETTLEMENT_CYCLE: {
    name: tr('Settlement cycle'),
    description: tr('How often lot owners are settled.'),
    format: (v) => CYCLE_LABELS[v] ?? v,
  },
};
