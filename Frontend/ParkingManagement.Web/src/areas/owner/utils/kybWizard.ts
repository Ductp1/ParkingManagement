import { rateCardPhase, type RateCardWindow } from '@/utils/rateCardPhase';

/** Wizard KYB 4 bước theo việc cần làm (Q9): Giấy tờ / Hiện trường / Vận hành + bảng giá / Khảo sát & nộp. */
export const KYB_STEPS = [1, 2, 3, 4] as const;
export type KybStep = (typeof KYB_STEPS)[number];

export interface KybWizardState {
  /** Q7: dùng ĐKKD đã nộp khi đăng ký đối tác thay cho tải lên. */
  usePartnerLicense: boolean;
  businessLicenseUrl: string;
  fireSafetyCertificateUrl: string;
  sitePhotoCount: number;
  /** Bảng giá của bãi; null = chưa tải xong / lỗi tải (không chặn để chủ bãi vẫn lưu được, BE/Admin vẫn kiểm lúc duyệt). */
  rateCards: RateCardWindow[] | null;
  isLargeLot: boolean;
  /** Giá trị ô datetime-local (giờ máy), '' = chưa chọn. */
  fieldSurveyAt: string;
}

/** Bãi có bảng giá đang hoặc sắp áp dụng (bảng chờ duyệt / lưu trữ không tính). */
export const hasUsableRateCard = (cards: RateCardWindow[], now: Date = new Date()): boolean =>
  cards.some((c) => ['current', 'scheduled'].includes(rateCardPhase(c, now)));

/** Lỗi của một bước (null = bước đó đủ). Cùng quy tắc BE SubmitKybApplicationUseCase + Q3 (bắt có bảng giá trước khi nộp). */
export const kybStepError = (step: KybStep, s: KybWizardState, now: Date = new Date()): string | null => {
  switch (step) {
    case 1:
      if (!s.usePartnerLicense && !s.businessLicenseUrl.trim()) return 'Bước 1: Vui lòng tải lên Giấy phép ĐKKD (hoặc dùng bản đã nộp khi đăng ký đối tác).';
      if (!s.fireSafetyCertificateUrl.trim()) return 'Bước 1: Vui lòng tải lên Giấy chứng nhận an toàn PCCC.';
      return null;
    case 2:
      return s.sitePhotoCount === 0 ? 'Bước 2: Cần ít nhất 1 ảnh chụp hiện trường thực tế của bãi xe.' : null;
    case 3:
      return s.rateCards !== null && !hasUsableRateCard(s.rateCards, now)
        ? 'Bước 3: Bãi chưa có bảng giá – lập bảng giá trước khi nộp hồ sơ.'
        : null;
    case 4:
      if (!s.isLargeLot) return null;
      if (!s.fieldSurveyAt) return 'Bước 4: Bãi đỗ lớn (> 50 chỗ) bắt buộc phải hẹn lịch khảo sát thực địa.';
      if (new Date(s.fieldSurveyAt) <= now) return 'Bước 4: Thời gian hẹn khảo sát thực địa phải ở thời điểm tương lai.';
      return null;
  }
};

/** Bước đầu tiên còn thiếu khi bấm Nộp (null = nộp được). */
export const firstKybError = (s: KybWizardState, now: Date = new Date()): { step: KybStep; message: string } | null => {
  for (const step of KYB_STEPS) {
    const message = kybStepError(step, s, now);
    if (message) return { step, message };
  }
  return null;
};
