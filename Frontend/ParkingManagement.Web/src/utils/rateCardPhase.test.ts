import { describe, expect, it } from 'vitest';
import { neverPriced, rateCardPhase, vnMidnightIso, vnToday, earliestEffectiveDate } from './rateCardPhase';

const now = new Date('2026-11-29T15:30:00Z'); // 22:30 ngày 29/11 giờ VN
const card = (from: string, isActive = true, to: string | null = null) => ({ isActive, effectiveFromUtc: from, effectiveToUtc: to });

describe('rateCardPhase', () => {
  it('labels a future card as scheduled, not current (sự cố bảng giá 01/12 báo "Active")', () => {
    expect(rateCardPhase(card('2026-12-01T00:00:00Z'), now)).toBe('scheduled');
  });
  it('current, ended and inactive', () => {
    expect(rateCardPhase(card('2026-11-01T00:00:00Z'), now)).toBe('current');
    expect(rateCardPhase(card('2026-11-01T00:00:00Z', true, '2026-11-20T00:00:00Z'), now)).toBe('ended');
    expect(rateCardPhase(card('2026-11-01T00:00:00Z', false), now)).toBe('inactive');
  });
  it('neverPriced only when no card has reached its date, switched-off ones included', () => {
    expect(neverPriced([card('2026-12-01T00:00:00Z'), card('2026-12-05T00:00:00Z', false)], now)).toBe(true);
    expect(neverPriced([card('2026-11-01T00:00:00Z', false)], now)).toBe(false);
    expect(neverPriced([card('2026-11-01T00:00:00Z')], now)).toBe(false);
  });
});

describe('Vietnam dates', () => {
  it('midnight in Vietnam is 17:00 UTC the day before', () => {
    expect(vnMidnightIso('2026-12-01')).toBe('2026-11-30T17:00:00.000Z');
  });
  it('today follows Vietnam time even when UTC is still the previous day', () => {
    expect(vnToday(new Date('2026-11-29T18:00:00Z'))).toBe('2026-11-30');
  });
});

describe('earliestEffectiveDate', () => {
  it.each([
    ['2026-12-01T04:59:00Z', '2026-12-02'], // 11:59 giờ VN → ngày mai (cách hơn 12 giờ)
    ['2026-12-01T05:00:00Z', '2026-12-02'], // đúng 12:00 → còn đủ 12 giờ
    ['2026-12-01T07:19:00Z', '2026-12-03'], // 14:19 → ngày mai không đủ 12 giờ
  ])('%s → %s', (now, expected) => {
    expect(earliestEffectiveDate(new Date(now))).toBe(expected);
  });
});
