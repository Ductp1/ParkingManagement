import { tr } from '@/i18n';
/**
 * Nhãn + màu trạng thái lấy từ giá trị enum SharedKernel (src/types/adminEnums.ts).
 * Nhãn = humanise tên enum (PendingApproval → "Pending approval"), trừ vài từ viết tắt.
 * Tone theo mô tả component Shell/Status trên Figma (dot + text, không pill).
 */
export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const SPECIAL_LABELS: Record<string, string> = {
  LotOwner: tr('Lot owner'),
  NoShow: tr('No-show'),
  InApp: tr('In-app'),
  Vnpay: tr('VNPAY'),
  Momo: tr('MoMo'),
  VietQr: tr('VietQR'),
  PmsApi: tr('PMS API'),
  EdgeIot: tr('Edge IoT'),
  AnprCamera: tr('ANPR camera'),
  QrScanner: tr('QR scanner'),
  Qr: tr('QR'),
  Ocr: tr('OCR'),
  Suv: tr('SUV'),
};

/** PendingApproval → "Pending approval"; giữ nguyên chuỗi đã có khoảng trắng. */
export const humanizeEnum = (value: string | null | undefined): string => {
  if (!value) return '—';
  if (SPECIAL_LABELS[value]) return SPECIAL_LABELS[value];
  if (/\s/.test(value) || /Service$/.test(value)) return tr(value);
  const words = value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2');
  return tr(words.charAt(0).toUpperCase() + words.slice(1).toLowerCase());
};

const SUCCESS = new Set([
  'Active', 'Approved', 'Activated', 'Synced', 'Paid', 'Succeeded', 'Completed', 'Verified', 'Online', 'Effective',
  'Resolved', 'Sent', 'Redeemed', 'Closed', 'Confirmed', 'Visible', 'Published', 'Signed',
]);
const WARNING = new Set([
  'PendingVerification', 'NeedsMoreInfo', 'Scheduled', 'Flagged', 'PendingApproval', 'PendingReview',
  'PendingPayment', 'PendingOwnerApproval', 'Pending', 'AwaitingOwner', 'Escalated', 'Warning', 'Processing', 'Maintenance',
  'Investigating', 'TemporarySuspension', 'RankingPenalty', 'InProgress', 'Leaving', 'Requested', 'Issued', 'Abnormal',
  'PartiallyRefunded',
]);
const DANGER = new Set([
  'Rejected', 'Locked', 'Banned', 'Suspended', 'Failed', 'Cancelled', 'CancelledNoRefund', 'NoShow', 'Expired', 'Offline',
  'Critical', 'PermanentBan', 'Terminated', 'Revoked', 'Dismissed',
]);
const INFO = new Set([
  'Submitted', 'UnderReview', 'CheckedIn', 'Parking', 'CheckedOut', 'AccountIssued', 'Open', 'OwnerResponded', 'Refunded', 'Current',
  'Info',
]);

export const statusTone = (value: string | null | undefined): StatusTone => {
  if (!value) return 'neutral';
  if (SUCCESS.has(value)) return 'success';
  if (WARNING.has(value)) return 'warning';
  if (DANGER.has(value)) return 'danger';
  if (INFO.has(value)) return 'info';
  return 'neutral';
};
