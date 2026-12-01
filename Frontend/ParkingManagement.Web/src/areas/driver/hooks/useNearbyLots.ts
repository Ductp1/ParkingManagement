import { useEffect, useState } from 'react';
import { parkingApi } from '@/api/parkingApi';
import type { ParkingLotSearchItemDto } from '@/types/parking';

/**
 * Bãi quanh tọa độ đang chọn. Chưa tìm khi GPS còn đang định vị; kết quả của lần tìm cũ (tọa độ / bán kính trước)
 * về sau thì bỏ, nếu không danh sách quanh điểm mặc định sẽ đè lên danh sách quanh vị trí thật.
 */
export const useNearbyLots = (lat: number, lng: number, radiusKm: number, vehicleHeightCm: number, isLocating: boolean) => {
  const [lots, setLots] = useState<ParkingLotSearchItemDto[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (isLocating) return;
    let alive = true;
    setIsLoading(true);
    parkingApi
      .search({ lat, lng, radiusKm, vehicleHeightCm: vehicleHeightCm > 0 ? vehicleHeightCm : undefined, limit: 30 })
      .then((data) => alive && setLots(data ?? []))
      .catch((err) => {
        if (!alive) return;
        console.error('Lỗi khi tải danh sách bãi xe:', err);
        setLots([]);
      })
      .finally(() => alive && setIsLoading(false));
    return () => {
      alive = false;
    };
  }, [lat, lng, radiusKm, vehicleHeightCm, isLocating]);

  return { lots, isLoading };
};
