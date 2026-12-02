import { useEffect, useState } from 'react';
import { bookingApi } from '@/api/bookingApi';

/** Giá "từ X đ/giờ" của các bãi, gọi một lần cho cả danh sách. */
export const useFromPrices = (lotIds: number[]) => {
  const key = [...lotIds].sort((a, b) => a - b).join(',');
  const [result, setResult] = useState<{ key: string; prices: Map<number, number> | null }>({ key: '', prices: null });

  useEffect(() => {
    if (!key) return;
    let alive = true;
    bookingApi
      .getFromPrices(key.split(',').map(Number))
      .then((rows) => alive && setResult({ key, prices: new Map(rows.map((r) => [r.parkingLotId, r.pricePerHour])) }))
      .catch(() => alive && setResult({ key, prices: null }));
    return () => {
      alive = false;
    };
  }, [key]);

  const current = result.key === key;
  return (lotId: number): string => {
    if (!current) return 'Đang tải giá…';
    if (!result.prices) return 'Chưa tải được giá';
    const price = result.prices.get(lotId);
    return price === undefined ? 'Chưa có bảng giá' : `Từ ${price.toLocaleString('vi-VN')} đ/giờ`;
  };
};
