import { describe, expect, it } from 'vitest';
import { firstKybError, hasUsableRateCard, kybStepError, type KybWizardState } from './kybWizard';

const now = new Date('2026-11-30T03:00:00Z');
const ready: KybWizardState = {
  usePartnerLicense: false,
  businessLicenseUrl: '/api/v1/parking-lots/1/kyb/documents/dkkd.pdf',
  fireSafetyCertificateUrl: '/api/v1/parking-lots/1/kyb/documents/pccc.pdf',
  sitePhotoCount: 1,
  rateCards: [{ isActive: true, effectiveFromUtc: '2026-11-01T00:00:00Z' }],
  isLargeLot: true,
  fieldSurveyAt: '2026-12-02T09:00',
};

describe('kybWizard', () => {
  it('accepts a complete application', () => {
    expect(firstKybError(ready, now)).toBeNull();
  });

  it('step 1 needs a licence upload unless the partner licence is reused, and always the fire certificate', () => {
    expect(kybStepError(1, { ...ready, businessLicenseUrl: '' }, now)).toContain('ĐKKD');
    expect(kybStepError(1, { ...ready, businessLicenseUrl: '', usePartnerLicense: true }, now)).toBeNull();
    expect(kybStepError(1, { ...ready, fireSafetyCertificateUrl: ' ' }, now)).toContain('PCCC');
  });

  it('step 3 needs a current or scheduled rate card, but does not block while cards are unknown', () => {
    expect(kybStepError(3, { ...ready, rateCards: [] }, now)).toContain('bảng giá');
    expect(kybStepError(3, { ...ready, rateCards: [{ isActive: false, effectiveFromUtc: '2026-11-01T00:00:00Z' }] }, now)).not.toBeNull();
    expect(kybStepError(3, { ...ready, rateCards: null }, now)).toBeNull();
    expect(hasUsableRateCard([{ isActive: true, effectiveFromUtc: '2026-12-01T00:00:00Z' }], now)).toBe(true);
  });

  it('step 4 needs a future survey time only for lots over 50 slots', () => {
    expect(kybStepError(4, { ...ready, fieldSurveyAt: '' }, now)).toContain('khảo sát');
    expect(kybStepError(4, { ...ready, fieldSurveyAt: '2026-11-01T09:00' }, now)).toContain('tương lai');
    expect(kybStepError(4, { ...ready, isLargeLot: false, fieldSurveyAt: '' }, now)).toBeNull();
  });

  it('reports the first missing step', () => {
    expect(firstKybError({ ...ready, sitePhotoCount: 0, rateCards: [] }, now)?.step).toBe(2);
  });
});
