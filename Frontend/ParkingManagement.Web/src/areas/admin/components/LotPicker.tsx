import React from 'react';
import { tr } from '@/i18n';
import type { AdminLotSummaryRow } from '@/types/adminLots';
import { ToolbarSelect } from './Toolbar';

interface LotPickerProps {
  /** Id bãi đang chọn dạng chuỗi ('' = chưa chọn / tất cả). */
  value: string;
  lots: AdminLotSummaryRow[];
  loading?: boolean;
  onChange: (value: string) => void;
  width?: number;
  /** Nhãn của lựa chọn rỗng: "Choose a lot" (bắt buộc chọn) hoặc "All lots". */
  emptyLabel?: string;
}

export const lotOptionLabel = (l: AdminLotSummaryRow): string =>
  `${l.name} · ${l.city}${l.status === 'Suspended' ? tr(' (Suspended)') : ''}`;

/**
 * Bộ chọn bãi (thay ô gõ Lot ID): dropdown tên bãi · thành phố, nguồn lots-summary qua useLotOptions.
 * Đang tải → khóa với nhãn "Loading…". Id trên URL không có trong danh sách vẫn được giữ để không mất bộ lọc.
 */
export const LotPicker: React.FC<LotPickerProps> = ({ value, lots, loading, onChange, width = 260, emptyLabel = tr('Choose a lot') }) => {
  const known = value === '' || lots.some((l) => String(l.parkingLotId) === value);
  const options = [
    { value: '', label: loading ? tr('Loading…') : emptyLabel },
    ...lots.map((l) => ({ value: String(l.parkingLotId), label: lotOptionLabel(l) })),
    ...(known || loading ? [] : [{ value, label: tr('Unknown lot') }]),
  ];
  return <ToolbarSelect label={tr('Lot')} value={value} options={options} onChange={onChange} width={width} disabled={loading} />;
};
