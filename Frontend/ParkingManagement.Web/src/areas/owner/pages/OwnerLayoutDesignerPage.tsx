import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { OwnerLayoutDesigner } from '../components/layout-designer/OwnerLayoutDesigner';

/** US-059: chủ bãi thiết kế sơ đồ bãi của mình (kể cả khi hồ sơ KYB đang duyệt). Máy chủ chỉ cho đúng chủ bãi sửa. */
export function OwnerLayoutDesignerPage() {
  const lotId = Number(useParams().lotId);
  const valid = Number.isInteger(lotId) && lotId > 0;
  // Mở từ bước 3 của hồ sơ KYB thì quay lại đúng bước đó.
  const fromKyb = useSearchParams()[0].get('from') === 'kyb';
  const back = !valid ? '/owner/lots' : fromKyb ? `/owner/kyb?lotId=${lotId}&step=3` : `/owner/lots?lotId=${lotId}`;
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link to={back} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 w-fit">
          <ArrowLeft size={16} aria-hidden="true" />
          {valid && fromKyb ? 'Quay lại hồ sơ KYB (bước 3)' : 'Quản lý bãi xe'}
        </Link>
        <h1 className="text-3xl font-extrabold text-slate-900">Thiết kế sơ đồ bãi</h1>
        <p className="text-sm text-slate-500">
          Thêm tầng, vẽ đường, cổng, dốc và ô đỗ, lưu nháp rồi bấm Xuất bản để áp dụng. Xem và khôi phục phiên bản cũ ở tab “Sơ đồ &amp; Phân
          tầng”.
        </p>
      </header>
      {valid ? (
        <OwnerLayoutDesigner key={lotId} lotId={lotId} />
      ) : (
        <p role="alert" className="text-sm font-semibold text-rose-700">Không tìm thấy bãi xe. Hãy chọn lại ở trang Quản lý bãi xe.</p>
      )}
    </div>
  );
}
