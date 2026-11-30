import { describe, expect, it } from 'vitest';
import { cardExpiry, issuePlaceFor, ISSUE_PLACES } from './representativeIdentity';

// Dữ liệu giả.
describe('cardExpiry', () => {
  it('uses the first renewal age more than two years after issue', () => {
    expect(cardExpiry('1990-05-20', '2021-06-01')).toBe('2030-05-20'); // 40 tuổi
    expect(cardExpiry('1997-05-20', '2021-06-01')).toBe('2037-05-20'); // cấp sát mốc 25 → mốc 40
  });
  it('has no expiry after the last renewal at 60', () => {
    expect(cardExpiry('1960-01-01', '2021-06-01')).toBeNull();
  });
  it('handles 29 February', () => {
    expect(cardExpiry('1996-02-29', '2016-01-01')).toBe('2021-02-28');
  });
  it('needs both dates', () => {
    expect(cardExpiry('', '2021-06-01')).toBeNull();
  });
});

describe('issuePlaceFor', () => {
  it('switches authority on 1 July 2024', () => {
    expect(issuePlaceFor('2024-06-30')).toBe(ISSUE_PLACES[0]);
    expect(issuePlaceFor('2024-07-01')).toBe(ISSUE_PLACES[1]);
    expect(issuePlaceFor('')).toBeNull();
  });
});
