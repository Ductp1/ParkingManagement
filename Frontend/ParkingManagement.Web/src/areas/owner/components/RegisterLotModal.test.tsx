import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RegisterLotModal } from './RegisterLotModal';

const h = vi.hoisted(() => ({ on: {} as Record<string, (e: unknown) => void>, create: vi.fn() }));
vi.mock('leaflet', () => {
  const layer = { addTo: () => layer, remove: () => {} };
  const map = { setView: () => map, on: (name: string, fn: (e: unknown) => void) => (h.on[name] = fn), remove: () => {} };
  return { default: { map: () => map, tileLayer: () => layer, circleMarker: () => layer } };
});
vi.mock('@/api/ownerLotsApi', () => ({ ownerLotsApi: { createParkingLot: h.create } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  h.create.mockReset();
});

const fill = () => {
  render(<RegisterLotModal isOpen onClose={() => {}} ownerProfileId={9} onSuccess={() => {}} />);
  fireEvent.change(screen.getByPlaceholderText('VD: Bãi Đỗ Xe Tòa Nhà Landmark 81'), { target: { value: 'Bãi Mẫu' } });
};

describe('RegisterLotModal', () => {
  it('needs a pin on the map before creating the lot', async () => {
    fill();
    fireEvent.change(screen.getByPlaceholderText('VD: 720A Điện Biên Phủ, Phường 22'), { target: { value: '1 Đường Mẫu' } });
    fireEvent.click(screen.getByRole('button', { name: /Đăng ký Bãi Đỗ Xe/ }));
    expect(await screen.findByText('Vui lòng ghim vị trí bãi trên bản đồ.')).toBeTruthy();
    expect(h.create).not.toHaveBeenCalled();
  });

  it('sends the pinned coordinates, the address found there and 00:00–00:00 for 24/7', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ address: { country_code: 'vn', house_number: '1', road: 'Đường Mẫu', suburb: 'Phường Mẫu', city: 'Thành phố Hồ Chí Minh' } }),
    }));
    h.create.mockResolvedValue({ id: 5 });
    fill();
    h.on.click({ latlng: { lat: 10.8407812, lng: 106.7975461, wrap: () => ({ lng: 106.7975461 }) } });
    await waitFor(() => expect(screen.getByDisplayValue('1 Đường Mẫu, Phường Mẫu')).toBeTruthy());
    fireEvent.click(screen.getByLabelText('Mở cửa 24/7'));
    fireEvent.click(screen.getByRole('button', { name: /Đăng ký Bãi Đỗ Xe/ }));

    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    expect(h.create.mock.calls[0][0]).toMatchObject({
      latitude: 10.840781,
      longitude: 106.797546,
      address: '1 Đường Mẫu, Phường Mẫu',
      city: 'Thành phố Hồ Chí Minh',
      district: null,
      openTime: '00:00:00',
      closeTime: '00:00:00',
    });
  });
});
