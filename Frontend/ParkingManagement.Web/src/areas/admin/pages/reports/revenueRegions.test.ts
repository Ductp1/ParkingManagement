import { describe, expect, it } from 'vitest';
import type { AdminLotSummaryRow } from '@/types/adminLots';
import type { AdminCommissionByLotDto } from '@/types/adminCommission';
import { cityKey, cityOptions, districtKey, districtOptions, lotsInArea, revenueByArea } from './revenueRegions';

const lot = (parkingLotId: number, city: string, district: string | null) =>
  ({ parkingLotId, name: `Lot ${parkingLotId}`, city, district, status: 'Active' }) as AdminLotSummaryRow;
const lots = [lot(1, 'TP.HCM', 'Q.1'), lot(2, 'Thành phố Hồ Chí Minh', 'Quận 1'), lot(3, 'TP. Hồ Chí Minh', null), lot(4, 'Đà Nẵng', 'Hải Châu')];

describe('revenue regions', () => {
  it('treats different spellings of one place as the same', () => {
    expect(new Set(lots.slice(0, 3).map((l) => cityKey(l.city))).size).toBe(1);
    expect(districtKey('Q.1')).toBe(districtKey('Quận 1'));
    expect(cityOptions(lots).map((c) => c.label)).toEqual(['Đà Nẵng', 'Thành phố Hồ Chí Minh']);
  });

  it('narrows lots by city then district, keeping lots without a district selectable', () => {
    const city = cityKey('TP.HCM');
    expect(districtOptions(lots, city).map((d) => d.value)).toEqual(['quan 1', '-']);
    expect(lotsInArea(lots, city, '').map((l) => l.parkingLotId)).toEqual([1, 2, 3]);
    expect(lotsInArea(lots, city, 'quan 1').map((l) => l.parkingLotId)).toEqual([1, 2]);
    expect(lotsInArea(lots, city, '-').map((l) => l.parkingLotId)).toEqual([3]);
  });

  it('sums revenue per area', () => {
    const row = (parkingLotId: number, grossAmount: number) =>
      ({ parkingLotId, grossAmount, netAmount: grossAmount, commissionAmount: grossAmount / 10, transactionCount: 1 }) as AdminCommissionByLotDto;
    const areas = revenueByArea([row(1, 100), row(2, 50), row(4, 500), row(99, 1)], lots);

    expect(areas.map((a) => [a.city, a.lotCount, a.grossAmount, a.commissionAmount])).toEqual([
      ['Đà Nẵng', 1, 500, 50],
      ['Thành phố Hồ Chí Minh', 2, 150, 15],
      ['Unknown', 1, 1, 0.1],
    ]);
  });
});
