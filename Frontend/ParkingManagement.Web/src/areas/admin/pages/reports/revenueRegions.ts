import type { AdminLotSummaryRow } from '@/types/adminLots';
import { tr } from '@/i18n';
import type { AdminCommissionByLotDto } from '@/types/adminCommission';

export const UNKNOWN_DISTRICT = tr('Unknown district');

const strip = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();

/** Địa chỉ nhập tay nên cùng một nơi viết nhiều kiểu ("TP.HCM", "Thành phố Hồ Chí Minh"): gộp theo khóa chuẩn hóa. */
export const cityKey = (city: string): string => {
  const key = strip(city ?? '').replace(/^(thanh pho|tp) /, '');
  return key === 'hcm' || key === 'ho chi minh' ? 'ho chi minh' : key;
};

export const districtKey = (district: string | null): string =>
  district?.trim() ? strip(district).replace(/^(q|quan) ?(?=\d)/, 'quan ') : '';

export interface RegionOption {
  value: string;
  label: string;
}

const options = (entries: Array<[string, string]>): RegionOption[] => {
  const seen = new Map<string, string>();
  // Nhãn đầy đủ nhất đại diện cho nhóm.
  entries.forEach(([key, label]) => {
    if ((seen.get(key)?.length ?? -1) < label.length) seen.set(key, label);
  });
  return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
};

export const cityOptions = (lots: AdminLotSummaryRow[]) => options(lots.filter((l) => l.city?.trim()).map((l) => [cityKey(l.city), l.city.trim()]));

export const districtOptions = (lots: AdminLotSummaryRow[], city: string) =>
  options(
    lots
      .filter((l) => cityKey(l.city) === city)
      .map((l) => [districtKey(l.district) || '-', l.district?.trim() || UNKNOWN_DISTRICT])
  );

export const lotsInArea = (lots: AdminLotSummaryRow[], city: string, district: string) =>
  lots.filter((l) => (!city || cityKey(l.city) === city) && (!district || (districtKey(l.district) || '-') === district));

export interface AreaRevenueRow {
  key: string;
  city: string;
  district: string;
  lotCount: number;
  grossAmount: number;
  netAmount: number;
  commissionAmount: number;
  transactionCount: number;
}

/** Gộp doanh thu theo bãi thành theo (thành phố, quận); bãi không tra được địa chỉ vào nhóm "Unknown". */
export const revenueByArea = (rows: AdminCommissionByLotDto[], lots: AdminLotSummaryRow[]): AreaRevenueRow[] => {
  const byId = new Map(lots.map((l) => [l.parkingLotId, l]));
  const cities = new Map(cityOptions(lots).map((c) => [c.value, c.label]));
  const groups = new Map<string, AreaRevenueRow & { lotIds: Set<number> }>();
  rows.forEach((row) => {
    const lot = byId.get(row.parkingLotId);
    const city = lot ? cityKey(lot.city) : '';
    const district = lot ? districtKey(lot.district) : '';
    const key = `${city}|${district}`;
    const group = groups.get(key) ?? {
      key,
      city: lot ? (cities.get(city) ?? lot.city) : 'Unknown',
      district: lot?.district?.trim() || UNKNOWN_DISTRICT,
      lotCount: 0,
      grossAmount: 0,
      netAmount: 0,
      commissionAmount: 0,
      transactionCount: 0,
      lotIds: new Set<number>(),
    };
    group.lotIds.add(row.parkingLotId);
    group.lotCount = group.lotIds.size;
    group.grossAmount += row.grossAmount;
    group.netAmount += row.netAmount;
    group.commissionAmount += row.commissionAmount;
    group.transactionCount += row.transactionCount;
    groups.set(key, group);
  });
  return [...groups.values()].sort((a, b) => b.grossAmount - a.grossAmount || a.key.localeCompare(b.key));
};
