import { describe, expect, it } from 'vitest';
import type { OwnerPartnerDocumentsDto } from '@/types/partnerDocuments';
import { hasPartnerBusinessLicense, reusablePartnerDocuments, sameLotAddress } from './partnerDocuments';

const doc = (id: number, documentType: string) => ({
  id, documentType, originalFileName: `${documentType}.pdf`, contentType: 'application/pdf', sizeBytes: 1, uploadedAtUtc: '2026-11-01T00:00:00Z',
});
const partner: OwnerPartnerDocumentsDto = {
  applicationId: 7, applicationCode: 'PA-2026-0007', businessName: 'Hộ kinh doanh Mẫu', primaryLotAddress: 'Số 12, Đường Mẫu',
  submittedAtUtc: '2026-11-01T00:00:00Z',
  documents: [doc(1, 'BusinessLicense'), doc(2, 'IdCardFront'), doc(3, 'IdCardBack'), doc(4, 'LotLegalProof')],
};

describe('sameLotAddress', () => {
  it('ignores accents, case, punctuation and a trailing ward / city', () => {
    expect(sameLotAddress('so 12 duong mau', 'Số 12, Đường Mẫu')).toBe(true);
    expect(sameLotAddress('Số 12 Đường Mẫu, Phường Mẫu, TP.HCM', 'Số 12, Đường Mẫu')).toBe(true);
  });
  it('rejects a different house number or an empty address', () => {
    expect(sameLotAddress('Số 120 Đường Mẫu', 'Số 12, Đường Mẫu')).toBe(false);
    expect(sameLotAddress('', 'Số 12, Đường Mẫu')).toBe(false);
  });
});

describe('reusablePartnerDocuments', () => {
  it('keeps the lot legal proof only for the declared lot address', () => {
    expect(reusablePartnerDocuments(partner, 'Số 12 Đường Mẫu').map((d) => d.id)).toEqual([1, 2, 3, 4]);
    expect(reusablePartnerDocuments(partner, 'Số 99 Đường Khác').map((d) => d.id)).toEqual([1, 2, 3]);
    expect(reusablePartnerDocuments(null, 'x')).toEqual([]);
  });
  it('knows whether the partner application has a business licence', () => {
    expect(hasPartnerBusinessLicense(partner)).toBe(true);
    expect(hasPartnerBusinessLicense({ ...partner, documents: [doc(2, 'IdCardFront')] })).toBe(false);
    expect(hasPartnerBusinessLicense(null)).toBe(false);
  });
});
