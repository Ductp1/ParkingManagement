import { useEffect, useState } from 'react';
import { bookingApi } from '@/api/bookingApi';
import { quoteErrorText } from './useParkingQuote';

/**
 * Phụ phí gia hạn đúng cách server tính: giá cả lượt tới giờ mới trừ giá cả lượt tới giờ cũ.
 * `fees[giờ]` chỉ có khi đã lấy được báo giá.
 */
export const useExtensionFees = (code: string | null, hourOptions: readonly number[]) => {
  const [result, setResult] = useState<{ code: string; fees: Record<number, number>; error: string | null }>({
    code: '',
    fees: {},
    error: null,
  });
  const optionsKey = hourOptions.join(',');

  useEffect(() => {
    if (!code) return;
    let alive = true;
    const load = async () => {
      const booking = await bookingApi.getByCode(code);
      const quote = (endMs: number) =>
        bookingApi.getQuote(booking.parkingLotId, booking.vehicleType ?? 'Sedan', booking.startAtUtc, new Date(endMs).toISOString());
      const oldEnd = new Date(booking.endAtUtc).getTime();
      const base = await quote(oldEnd);
      const hours = optionsKey.split(',').map(Number);
      const quotes = await Promise.all(hours.map((h) => quote(oldEnd + h * 3_600_000)));
      return Object.fromEntries(hours.map((h, i) => [h, Math.max(0, quotes[i].finalAmount - base.finalAmount)]));
    };
    load()
      .then((fees) => alive && setResult({ code, fees, error: null }))
      .catch((err) => alive && setResult({ code, fees: {}, error: quoteErrorText(err) }));
    return () => {
      alive = false;
    };
  }, [code, optionsKey]);

  return result.code === code ? result : { code: code ?? '', fees: {} as Record<number, number>, error: null };
};
