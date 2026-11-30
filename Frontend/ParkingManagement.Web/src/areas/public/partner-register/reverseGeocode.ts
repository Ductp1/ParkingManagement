import type { AddressParts } from './registrationForm';

/**
 * Tra địa chỉ từ toạ độ bằng Nominatim (OpenStreetMap, không cần key). Chính sách dịch vụ: tối đa 1 yêu cầu/giây, không autocomplete –
 * chỉ gọi khi người dùng chọn một điểm. Chỉ toạ độ được gửi đi.
 */
const ENDPOINT = 'https://nominatim.openstreetmap.org/reverse';

export interface OsmAddress {
  country_code?: string;
  house_number?: string;
  road?: string;
  neighbourhood?: string;
  quarter?: string;
  suburb?: string;
  village?: string;
  town?: string;
  city_district?: string;
  city?: string;
  state?: string;
}

const WARD = /^(Phường|Xã|Thị trấn|Đặc khu)\s/i;

/** null = ngoài Việt Nam hoặc không có tỉnh/thành. Phần nào OSM không có thì để trống cho người dùng tự nhập. */
export const addressFromOsm = (a: OsmAddress | undefined): AddressParts | null => {
  const province = a?.state ?? a?.city;
  if (!a || a.country_code !== 'vn' || !province) return null;
  const named = [a.suburb, a.village, a.town, a.city_district, a.quarter, a.neighbourhood].find((v) => v && WARD.test(v));
  return {
    province,
    ward: named ?? a.suburb ?? a.village ?? a.town ?? '',
    street: a.road ? [a.house_number, a.road].filter(Boolean).join(' ') : '',
  };
};

export const reverseGeocode = async (lat: number, lng: number, signal: AbortSignal): Promise<AddressParts | null> => {
  const query = new URLSearchParams({ format: 'jsonv2', lat: lat.toFixed(6), lon: lng.toFixed(6), zoom: '18', addressdetails: '1', 'accept-language': 'vi' });
  const response = await fetch(`${ENDPOINT}?${query}`, { signal });
  if (!response.ok) throw new Error(`Nominatim ${response.status}`);
  const body = (await response.json()) as { address?: OsmAddress };
  return addressFromOsm(body.address);
};
