import { describe, expect, it } from 'vitest';
import { actionLabel, areaLabel, auditObjectText } from './auditLabels';

describe('audit labels', () => {
  it('turns action codes into sentences, splitting unknown ones', () => {
    expect(actionLabel('Settlement.Approved')).toBe('Approved a settlement');
    expect(actionLabel('Voucher.BatchIssued')).toBe('Voucher batch issued');
  });

  it('keeps business codes and hides internal ids', () => {
    expect(auditObjectText('Settlement', 'STL-20261116-0001')).toBe('Settlement STL-20261116-0001');
    expect(auditObjectText('FinancialAdjustment', '2')).toBe('Adjustment');
    expect(auditObjectText('FeatureFlag', 'FEATURE_VNPAY')).toBe('Feature: Online payment with VNPAY');
    expect(auditObjectText('SystemConfig', 'BOOKING_HOLD_MINUTES')).toBe('System setting');
  });

  it('names areas instead of services', () => {
    expect(areaLabel('PaymentService')).toBe('Payments');
  });
});
