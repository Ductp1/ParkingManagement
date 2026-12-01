import { useMemo } from 'react';
import { adminLotsApi } from '@/api/adminLotsApi';
import type { AdminLotSummaryRow } from '@/types/adminLots';
import { useAdminQuery, type AdminQueryResult } from './useAdminQuery';

export interface LotOptionsResult {
  query: AdminQueryResult<AdminLotSummaryRow[]>;
  /** Bãi cho bộ chọn: chỉ các trạng thái được yêu cầu, sắp theo tên (thứ tự của API). Rỗng khi chưa tải xong hoặc lỗi. */
  lots: AdminLotSummaryRow[];
  /** Mọi bãi, kể cả chờ duyệt / đình chỉ. */
  allLots: AdminLotSummaryRow[];
  /** Tra tên bãi theo id trong mọi bãi; undefined khi chưa có dữ liệu hoặc id không tồn tại. */
  byId: (id: number) => AdminLotSummaryRow | undefined;
}

const ACTIVE_ONLY: readonly string[] = ['Active'];
/** Bãi từng hoạt động: dùng cho màn xem lịch sử (cổng, ca trực). */
export const ACTIVE_AND_SUSPENDED: readonly string[] = ['Active', 'Suspended'];

/**
 * US-081: danh sách bãi dùng chung cho bộ chọn bãi (LotPicker) và tra tên bãi – nguồn lots-summary (ParkingService).
 * `statuses` chỉ lọc danh sách để chọn (mặc định chỉ bãi đang hoạt động); tra tên luôn trên mọi bãi.
 */
export const useLotOptions = (statuses: readonly string[] = ACTIVE_ONLY): LotOptionsResult => {
  const query = useAdminQuery(async () => (await adminLotsApi.lotsSummary()).lots, [], (lots) => lots.length === 0);
  const allLots = useMemo(() => query.data ?? [], [query.data]);
  const wanted = statuses.join(',');
  const lots = useMemo(() => allLots.filter((l) => wanted.split(',').includes(l.status)), [allLots, wanted]);
  const index = useMemo(() => new Map(allLots.map((l) => [l.parkingLotId, l])), [allLots]);
  return useMemo(() => ({ query, lots, allLots, byId: (id: number) => index.get(id) }), [query, lots, allLots, index]);
};
