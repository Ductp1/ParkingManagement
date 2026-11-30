import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LotMapPicker } from './LotMapPicker';
import { addressFromOsm } from './reverseGeocode';

const h = vi.hoisted(() => ({ on: {} as Record<string, (e: unknown) => void> }));
vi.mock('leaflet', () => {
  const layer = { addTo: () => layer, remove: () => {} };
  const map = { setView: () => map, on: (name: string, fn: (e: unknown) => void) => (h.on[name] = fn), remove: () => {} };
  return { default: { map: () => map, tileLayer: () => layer, circleMarker: () => layer } };
});

const benThanh = { country_code: 'vn', house_number: '16', road: 'Lê Lợi', neighbourhood: 'Khu phố 1', suburb: 'Phường Bến Thành', city: 'Thành phố Hồ Chí Minh' };
const at = { lat: 10.7725, lng: 106.698, wrap: () => ({ lng: 106.698 }) };
const openMap = (onAddress = vi.fn()) => {
  render(<LotMapPicker onAddress={onAddress} />);
  fireEvent.click(screen.getByRole('button', { name: 'Chọn trên bản đồ' }));
  return onAddress;
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('addressFromOsm', () => {
  it('tỉnh lấy state trước city; phường / xã theo tiền tố; thiếu đường thì để trống', () => {
    expect(addressFromOsm(benThanh)).toEqual({ province: 'Thành phố Hồ Chí Minh', ward: 'Phường Bến Thành', street: '16 Lê Lợi' });
    expect(addressFromOsm({ country_code: 'vn', state: 'Tỉnh Tây Ninh', city: 'Tân An', village: 'Xã Mỹ Yên', house_number: '5' })).toEqual({
      province: 'Tỉnh Tây Ninh',
      ward: 'Xã Mỹ Yên',
      street: '',
    });
  });

  it('ngoài Việt Nam hoặc không có tỉnh → null', () => {
    expect(addressFromOsm({ country_code: 'kh', city: 'Phnom Penh' })).toBeNull();
    expect(addressFromOsm({ country_code: 'vn', road: 'Lê Lợi' })).toBeNull();
    expect(addressFromOsm(undefined)).toBeNull();
  });
});

describe('LotMapPicker', () => {
  it('bấm bản đồ → chỉ gửi toạ độ tới Nominatim và trả địa chỉ; bấm dồn trong 1 giây bị bỏ qua', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ address: benThanh }) });
    vi.stubGlobal('fetch', fetch);
    const onAddress = openMap();
    h.on.click({ latlng: at });
    h.on.click({ latlng: at });
    await waitFor(() => expect(onAddress).toHaveBeenCalledWith({ province: 'Thành phố Hồ Chí Minh', ward: 'Phường Bến Thành', street: '16 Lê Lợi' }));
    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(fetch.mock.calls[0][0] as string);
    expect([url.host, url.searchParams.get('lat'), url.searchParams.get('lon')]).toEqual(['nominatim.openstreetmap.org', '10.772500', '106.698000']);
    expect(screen.getByRole('status').textContent).toContain('Đã điền địa chỉ');
  });

  it('dịch vụ lỗi → báo lỗi, không đụng ô địa chỉ', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const onAddress = openMap();
    h.on.click({ latlng: at });
    expect(await screen.findByText(/Không tra được địa chỉ lúc này/)).toBeTruthy();
    expect(onAddress).not.toHaveBeenCalled();
  });
});
