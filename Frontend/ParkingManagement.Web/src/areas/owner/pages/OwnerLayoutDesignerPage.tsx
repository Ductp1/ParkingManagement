import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import '@/areas/admin/theme/admin.css';
import { AdminToastProvider } from '@/areas/admin/components/AdminToastProvider';
// shortcut: dùng thẳng trình thiết kế của Admin Portal (giao diện tiếng Anh); tách ra components/layout-designer khi nhóm đồng ý.
import { LayoutTab } from '@/areas/admin/pages/operations/lots/layout/LotLayoutTab';

/** US-059: chủ bãi thiết kế sơ đồ bãi của mình (kể cả khi hồ sơ KYB đang duyệt). Máy chủ chỉ cho đúng chủ bãi sửa. */
export function OwnerLayoutDesignerPage() {
  const lotId = Number(useParams().lotId);
  const valid = Number.isInteger(lotId) && lotId > 0;
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <Link to={valid ? `/owner/lots?lotId=${lotId}` : '/owner/lots'} className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 w-fit">
          <ArrowLeft size={16} aria-hidden="true" />
          Quản lý bãi xe
        </Link>
        <h1 className="text-3xl font-extrabold text-slate-900">Thiết kế sơ đồ bãi</h1>
        <p className="text-sm text-slate-500">
          Vẽ đường, cổng, ramp và ô đỗ cho từng tầng, lưu nháp rồi bấm Publish để áp dụng. Thêm khu vực / tầng và xem phiên bản cũ ở tab
          “Sơ đồ &amp; Phân tầng”.
        </p>
      </header>
      {valid ? (
        <div className="admin-scope">
          <AdminToastProvider>
            <LayoutTab key={lotId} lotId={lotId} ownerMode />
          </AdminToastProvider>
        </div>
      ) : (
        <p role="alert" className="text-sm font-semibold text-rose-700">Không tìm thấy bãi xe. Hãy chọn lại ở trang Quản lý bãi xe.</p>
      )}
    </div>
  );
}
