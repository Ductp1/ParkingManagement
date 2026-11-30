import { describe, expect, it } from 'vitest';
import { citizenCardWarnings, parseCitizenCardQr } from './citizenCardQr';

// Dữ liệu giả hoàn toàn (không phải thẻ thật).
const FAKE = '079090001234|123456789|Nguyễn Văn Mẫu|20051990|Nam|Số 1 Đường Giả, Phường Mẫu, TP. Thử|01062021';

describe('parseCitizenCardQr', () => {
  it('parses the seven parts and derives place and expiry', () => {
    expect(parseCitizenCardQr(FAKE)).toEqual({
      idNumber: '079090001234',
      fullName: 'Nguyễn Văn Mẫu',
      dateOfBirth: '1990-05-20',
      gender: 'Nam',
      address: 'Số 1 Đường Giả, Phường Mẫu, TP. Thử',
      issueDate: '2021-06-01',
      issuePlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội',
      expiryDate: '2030-05-20',
    });
  });
  it('ignores extra parts at the end', () => {
    expect(parseCitizenCardQr(`${FAKE}|thêm|nữa`)?.idNumber).toBe('079090001234');
  });
  it('fills nothing when a part is missing or malformed', () => {
    expect(parseCitizenCardQr(FAKE.split('|').slice(0, 6).join('|'))).toBeNull();
    expect(parseCitizenCardQr(FAKE.replace('20051990', '31021990'))).toBeNull(); // 31/02 không tồn tại
    expect(parseCitizenCardQr(FAKE.replace('079090001234', '07909000123'))).toBeNull();
    expect(parseCitizenCardQr(FAKE.replace('|Nam|', '|Khác|'))).toBeNull();
    expect(parseCitizenCardQr('https://example.com')).toBeNull();
  });
  it('uses the Ministry after 1 July 2024', () => {
    expect(parseCitizenCardQr(FAKE.replace('01062021', '01072024'))?.issuePlace).toBe('Bộ Công an');
  });
});

describe('citizenCardWarnings', () => {
  const card = { idNumber: '079090001234', dateOfBirth: '1990-05-20', gender: 'Nam' as const, expiryDate: '2030-05-20' };
  it('is quiet for a consistent card', () => {
    expect(citizenCardWarnings(card, '2026-11-30')).toEqual([]);
  });
  it('warns on expiry, gender/century digit and birth year digits', () => {
    expect(citizenCardWarnings({ ...card, expiryDate: '2025-01-01' }, '2026-11-30')).toHaveLength(1);
    expect(citizenCardWarnings({ ...card, gender: 'Nữ' }, '2026-11-30')).toHaveLength(1);
    expect(citizenCardWarnings({ ...card, idNumber: '079091001234' }, '2026-11-30')).toHaveLength(1);
  });
});
