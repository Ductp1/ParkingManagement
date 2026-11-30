const KEY = 'contract-preview';
export const CONTRACT_PREVIEW_PATH = '/admin/operations/lot-contracts/preview';

/**
 * Mở tab trống ngay trong lúc bấm (sau await trình duyệt chặn popup); null khi popup bị chặn.
 * HTML có số CCCD và tài khoản nên chỉ nằm trong sessionStorage của tab đó (mất khi đóng tab), rồi trang preview hiển thị
 * trong iframe sandbox như ContractViewer: không mở blob HTML trực tiếp vì nó chạy script trong origin của portal.
 */
export const openContractPreviewTab = () => {
  const tab = window.open('about:blank', '_blank');
  return (
    tab && {
      show(html: string) {
        tab.sessionStorage.setItem(KEY, html);
        tab.location.href = CONTRACT_PREVIEW_PATH;
      },
      close: () => tab.close(),
    }
  );
};

/** null khi trang được mở trực tiếp, không qua nút “Preview contract”. */
export const readContractPreview = (): string | null => sessionStorage.getItem(KEY);
