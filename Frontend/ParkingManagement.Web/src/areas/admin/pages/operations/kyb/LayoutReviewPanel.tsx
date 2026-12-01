import React from 'react';
import { tr } from '@/i18n';
import { adminLayoutApi } from '@/api/adminLayoutApi';
import { adminOperationsApi } from '@/api/adminOperationsApi';
import { AdminButton } from '../../../components/AdminButton';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { Panel } from '../../../components/Panel';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { formatNumber } from '../../../utils/format';

/** Số tầng của bãi và số tầng đã có sơ đồ xuất bản. */
const loadFloors = async (lotId: number) => {
  const tree = await adminOperationsApi.getParkingLotHierarchy(lotId);
  const floors = tree.zones.flatMap((zone) => zone.floors);
  const layouts = await Promise.all(floors.map((floor) => adminLayoutApi.getLayout(floor.id)));
  return { total: floors.length, published: layouts.filter((l) => l.versionNo > 0 && l.publishedAtUtc).length };
};

/** Bước sơ đồ khi duyệt KYB: bãi phải có ô đỗ đang hoạt động trước khi duyệt (US-055). */
export const LayoutReviewPanel: React.FC<{ lotId: number; activeSlotCount: number; onDesign: () => void }> = ({
  lotId,
  activeSlotCount,
  onDesign,
}) => {
  const floors = useAdminQuery(() => loadFloors(lotId), [lotId]);
  const value = (pick: (f: { total: number; published: number }) => string) =>
    floors.data ? pick(floors.data) : floors.status === 'loading' ? '…' : tr('Could not load');

  return (
    <Panel title={tr('Parking layout')} description={tr('A lot needs a published layout with at least one active slot before approval')}>
      <div className="flex flex-col items-start gap-3">
        <DetailList>
          <DetailRow label={tr('Floors')}>{value((f) => formatNumber(f.total))}</DetailRow>
          <DetailRow label={tr('Published layouts')}>{value((f) => tr('{0} of {1} floors', formatNumber(f.published), formatNumber(f.total)))}</DetailRow>
          <DetailRow label={tr('Active slots')}>{formatNumber(activeSlotCount)}</DetailRow>
        </DetailList>
        <AdminButton variant="secondary" icon="edit" onClick={onDesign}>
          {tr('Design layout')}
        </AdminButton>
      </div>
    </Panel>
  );
};
