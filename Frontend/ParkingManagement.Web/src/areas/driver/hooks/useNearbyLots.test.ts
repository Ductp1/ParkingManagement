import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parkingApi } from '@/api/parkingApi';
import type { ParkingLotSearchItemDto } from '@/types/parking';
import { useNearbyLots } from './useNearbyLots';

const lot = (id: number) => ({ id }) as ParkingLotSearchItemDto;

afterEach(() => vi.restoreAllMocks());

describe('useNearbyLots', () => {
  it('does not search while GPS is still locating', () => {
    const search = vi.spyOn(parkingApi, 'search').mockResolvedValue([]);
    renderHook(() => useNearbyLots(10.7769, 106.7009, 5, 0, true));
    expect(search).not.toHaveBeenCalled();
  });

  it('ignores an older response that arrives after the newer one', async () => {
    const resolvers: Array<(lots: ParkingLotSearchItemDto[]) => void> = [];
    vi.spyOn(parkingApi, 'search').mockImplementation(() => new Promise((resolve) => resolvers.push(resolve)));
    const { result, rerender } = renderHook(({ lat }) => useNearbyLots(lat, 106.7, 5, 0, false), {
      initialProps: { lat: 10.77 },
    });
    rerender({ lat: 10.85 });

    await act(async () => resolvers[1]([lot(12)]));
    await act(async () => resolvers[0]([lot(1), lot(2)]));

    expect(result.current.lots.map((l) => l.id)).toEqual([12]);
    expect(result.current.isLoading).toBe(false);
  });
});
