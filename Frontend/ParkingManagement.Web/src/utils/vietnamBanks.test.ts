import { describe, expect, it } from 'vitest';
import { BANK_BIN, VIETNAM_BANKS } from './vietnamBanks';

describe('VIETNAM_BANKS', () => {
  it('has unique 6-digit BINs and names', () => {
    expect(VIETNAM_BANKS.every((b) => BANK_BIN.test(b.bin))).toBe(true);
    expect(new Set(VIETNAM_BANKS.map((b) => b.bin)).size).toBe(VIETNAM_BANKS.length);
    expect(new Set(VIETNAM_BANKS.map((b) => b.name)).size).toBe(VIETNAM_BANKS.length);
  });
});
