import { useEffect, useState } from 'react';
import { apiClient } from '@/api/client';

/**
 * Tệp nằm sau API cần đăng nhập (vd tài liệu KYB /api/v1/parking-lots/{id}/kyb/documents/...).
 * <img src> / <a href> không gửi Bearer token nên bị 401 → tải bằng apiClient rồi dùng blob URL.
 * URL ngoài (seed, https://...) dùng thẳng.
 */
export const needsAuthorizedFetch = (url: string | null | undefined): url is string =>
  !!url && url.startsWith('/api/');

const fetchBlob = async (url: string): Promise<Blob> =>
  (await apiClient.get<Blob>(url, { responseType: 'blob' })).data;

/** Blob URL của tệp (thu hồi khi đổi url / rời trang). `failed` = tải lỗi (401, 404, mạng). */
export function useAuthorizedFileUrl(url: string | null | undefined): { src: string | null; failed: boolean } {
  const direct = url && !needsAuthorizedFetch(url) ? url : null;
  const [state, setState] = useState<{ url: string; src: string | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!needsAuthorizedFetch(url)) return;
    let objectUrl: string | null = null;
    let cancelled = false;
    fetchBlob(url).then(
      (blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ url, src: objectUrl, failed: false });
      },
      () => {
        if (!cancelled) setState({ url, src: null, failed: true });
      }
    );
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);

  if (direct) return { src: direct, failed: false };
  if (!url || state?.url !== url) return { src: null, failed: false };
  return { src: state.src, failed: state.failed };
}

/**
 * Mở tệp ở tab mới. Mở tab ngay trong lúc bấm (tránh chặn popup) rồi mới gán blob URL.
 * Chỉ dùng cho PDF / ảnh đã qua kiểm magic bytes ở server, không dùng cho HTML.
 */
export async function openAuthorizedFile(url: string): Promise<void> {
  if (!needsAuthorizedFetch(url)) {
    window.open(url, '_blank', 'noopener');
    return;
  }
  const tab = window.open('', '_blank');
  try {
    const objectUrl = URL.createObjectURL(await fetchBlob(url));
    if (tab) tab.location.href = objectUrl;
    else window.location.assign(objectUrl);
    // Đủ lâu để tab mới nạp xong; không thu hồi ngay vì tab vẫn đang đọc blob.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}
