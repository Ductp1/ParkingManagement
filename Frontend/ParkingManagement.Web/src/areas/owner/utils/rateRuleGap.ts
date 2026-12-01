import type { CreateRateRuleRequest } from '@/api/ownerPricingApi';

/** Loại xe theo enum VehicleType của backend. */
export const RATE_VEHICLE_TYPES = [
  { value: 'Sedan', label: 'Sedan' },
  { value: 'Suv', label: 'SUV' },
  { value: 'Pickup', label: 'Bán tải' },
  { value: 'Van', label: 'Van' },
  { value: 'Oversized', label: 'Quá khổ' },
  { value: 'Motorbike', label: 'Xe máy' },
] as const;

/**
 * Cùng luật server (RateRuleCoverage): bậc giá của mỗi loại xe phải liên tục từ phút 0 và bậc cuối không có phút kết thúc.
 * Trả mô tả chỗ sai đầu tiên, null nếu hợp lệ.
 */
export const findRateRuleGap = (rules: Array<Pick<CreateRateRuleRequest, 'vehicleType' | 'fromMinute' | 'toMinute'>>): string | null => {
  const reversed = rules.findIndex((r) => r.toMinute != null && r.toMinute <= r.fromMinute);
  if (reversed >= 0) return `Bậc ${reversed + 1}: "Đến phút" phải lớn hơn "Từ phút".`;
  for (const { value, label } of RATE_VEHICLE_TYPES) {
    const own = rules.filter((r) => r.vehicleType === value).sort((a, b) => a.fromMinute - b.fromMinute);
    if (own.length === 0) continue;
    let covered: number | null = 0;
    for (const rule of own) {
      if (covered === null || rule.fromMinute < covered) return `Bậc giá bị chồng lấn từ phút ${rule.fromMinute} (xe ${label}).`;
      if (rule.fromMinute > covered) return `Bậc giá bị hở ${covered}–${rule.fromMinute} phút (xe ${label}).`;
      covered = rule.toMinute ?? null;
    }
    if (covered !== null) return `Bậc giá bị hở từ phút ${covered} trở đi (xe ${label}): bậc cuối phải để trống "Đến phút".`;
  }
  return null;
};
