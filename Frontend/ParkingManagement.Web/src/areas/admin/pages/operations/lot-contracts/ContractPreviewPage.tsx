import React from 'react';
import { ContractViewer } from './ContractViewer';
import { readContractPreview } from './contractPreviewTab';

/** Tab xem trước hợp đồng (mở từ hộp thoại Create / Revise lot contract). Đóng = đóng tab. */
export const ContractPreviewPage: React.FC = () => {
  const html = readContractPreview();
  if (html === null) {
    return (
      <p className="adm-type-body-default p-6 text-(--admin-text-secondary)">
        There is no preview in this tab. Close it and choose “Preview contract” again.
      </p>
    );
  }
  return <ContractViewer title="Contract preview (watermarked, not saved)" html={html} onClose={() => window.close()} />;
};
