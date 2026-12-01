/** Phần tối thiểu của bảng giá để xét trạng thái (dùng chung Owner + Admin). */
export interface RateCardWindow {
  isActive: boolean;
  effectiveFromUtc: string;
  effectiveToUtc?: string | null;
}

export type RateCardPhase = 'current' | 'scheduled' | 'ended' | 'inactive';

/**
 * Trạng thái thật theo thời gian. isActive chỉ nghĩa là "chưa bị thay thế / không chờ duyệt":
 * bảng giá isActive nhưng chưa tới ngày hiệu lực là "Sắp áp dụng", chưa báo giá được cho tài xế.
 * Cùng điều kiện PaymentService / AdminService dùng (effectiveFrom ≤ now < effectiveTo).
 */
export const rateCardPhase = (card: RateCardWindow, now: Date = new Date()): RateCardPhase => {
  if (!card.isActive) return 'inactive';
  if (new Date(card.effectiveFromUtc) > now) return 'scheduled';
  if (card.effectiveToUtc && new Date(card.effectiveToUtc) <= now) return 'ended';
  return 'current';
};

/** Bãi chưa từng có giá nào có hiệu lực → bảng giá đầu tiên được áp dụng ngay (PaymentService cho phép). */
export const neverPriced = (cards: RateCardWindow[], now: Date = new Date()): boolean =>
  cards.every((c) => new Date(c.effectiveFromUtc) > now);

/** "2026-12-01" → 00:00 giờ Việt Nam (UTC+7). new Date('2026-12-01') là 00:00 UTC = 07:00 sáng giờ VN. */
export const vnMidnightIso = (date: string): string => new Date(`${date}T00:00:00+07:00`).toISOString();

/**
 * Ngày sớm nhất chọn được khi bãi đã có giá (US-072: báo khách trước 12 giờ): 00:00 giờ VN của ngày đó
 * phải sau hiện tại ít nhất 12 giờ.
 */
export const earliestEffectiveDate = (now: Date = new Date()): string => {
  const earliest = new Date(now.getTime() + 12 * 60 * 60 * 1000);
  const day = vnToday(earliest);
  return new Date(vnMidnightIso(day)) >= earliest ? day : vnToday(new Date(earliest.getTime() + 24 * 60 * 60 * 1000));
};

/** Ngày hôm nay theo giờ Việt Nam, dạng yyyy-MM-dd cho <input type="date">. */
export const vnToday = (now: Date = new Date()): string =>
  new Date(now.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
