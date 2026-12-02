import { useEffect, useState } from 'react';
import { bookingApi } from '@/api/bookingApi';
import type { PriceQuoteDto } from '@/types/booking';

export const quoteErrorText = (err: unknown): string => {
  const data = (err as { response?: { data?: { detail?: string; title?: string } } })?.response?.data;
  if (data?.detail?.includes('Bảng giá')) return 'Bãi chưa có bảng giá nên chưa nhận đặt chỗ.';
  return data?.detail || data?.title || 'Chưa lấy được giá, vui lòng thử lại sau.';
};

/**
 * Báo giá từ bảng giá của bãi cho khung giờ đang chọn. Không có giá dự phòng ở web:
 * `quote` null (đang tải, giờ không hợp lệ hoặc lỗi) thì không được đặt chỗ.
 */
export const useParkingQuote = (
  lotId: number | undefined,
  vehicleType: string,
  startAtLocal: string,
  endAtLocal: string,
  enabled = true
) => {
  const start = new Date(startAtLocal).getTime();
  const end = new Date(endAtLocal).getTime();
  const valid = enabled && Boolean(lotId) && end > start;
  const key = valid ? `${lotId}|${vehicleType}|${start}|${end}` : '';
  const [result, setResult] = useState<{ key: string; quote: PriceQuoteDto | null; error: string | null }>({
    key: '',
    quote: null,
    error: null,
  });

  useEffect(() => {
    if (!key) return;
    let alive = true;
    bookingApi
      .getQuote(lotId!, vehicleType, new Date(start).toISOString(), new Date(end).toISOString())
      .then((quote) => alive && setResult({ key, quote, error: null }))
      .catch((err) => alive && setResult({ key, quote: null, error: quoteErrorText(err) }));
    return () => {
      alive = false;
    };
  }, [key, lotId, vehicleType, start, end]);

  // Kết quả của khung giờ cũ không được hiển thị cho khung giờ mới.
  const current = key !== '' && result.key === key;
  return {
    quote: current ? result.quote : null,
    error: !valid && enabled && end <= start ? 'Giờ ra dự kiến phải sau giờ vào dự kiến.' : current ? result.error : null,
    isLoading: key !== '' && !current,
  };
};
