import { describe, expect, it } from 'vitest';
import { findRateRuleGap } from './rateRuleGap';

const rule = (fromMinute: number, toMinute: number | null, vehicleType = 'Sedan') => ({
  vehicleType,
  fromMinute,
  toMinute,
  blockMinutes: 60,
  pricePerBlock: 10000,
  sortOrder: 1,
});

describe('findRateRuleGap', () => {
  it('accepts continuous tiers in any order', () => {
    expect(findRateRuleGap([rule(60, null), rule(0, 60), rule(0, null, 'Suv')])).toBeNull();
  });

  it.each([
    [[rule(0, 60), rule(240, null)], 'hở 60–240'],
    [[rule(0, 120), rule(60, null)], 'chồng lấn'],
    [[rule(0, 60)], 'từ phút 60 trở đi'],
    [[rule(0, null), rule(30, null, 'Suv')], 'xe SUV'],
    [[rule(0, 60), rule(60, 30)], 'Bậc 2'],
  ])('rejects broken tiers', (rules, expected) => {
    expect(findRateRuleGap(rules)).toContain(expected);
  });
});
