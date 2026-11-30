import { describe, expect, it } from 'vitest';
import { toLocalDateTimeInput } from './localDateTime';

describe('toLocalDateTimeInput', () => {
  it('round-trips through new Date(value) without shifting the time', () => {
    const utc = '2026-11-30T05:05:00Z';
    const local = toLocalDateTimeInput(utc);
    expect(new Date(local).toISOString()).toBe('2026-11-30T05:05:00.000Z');
  });
});
