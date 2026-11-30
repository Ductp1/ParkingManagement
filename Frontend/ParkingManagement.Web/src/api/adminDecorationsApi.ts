import { adminRequest } from './adminClientApi';
import { apiClient } from './client';
import type { DecorationPlacement, LotDecorationDto } from '@/types/adminDecorations';

/** Vật trang trí 3D (US-059): đọc công khai, thêm / sửa / xóa chỉ Admin. */
const BASE = '/api/v1/admin';

export const MAX_MODEL_BYTES = 20 * 1024 * 1024;

export const adminDecorationsApi = {
  list: (lotId: number) => adminRequest<LotDecorationDto[]>({ method: 'GET', url: `${BASE}/parking-lots/${lotId}/decorations` }),

  upload: (lotId: number, floorId: number, file: File, placement: DecorationPlacement) => {
    const form = new FormData();
    form.append('file', file);
    form.append('floorId', String(floorId));
    for (const [key, value] of Object.entries(placement)) form.append(key, String(value));
    // Ghi đè JSON mặc định của apiClient; trình duyệt tự thêm boundary.
    return adminRequest<LotDecorationDto>({
      method: 'POST',
      url: `${BASE}/parking-lots/${lotId}/decorations`,
      data: form,
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120_000,
    });
  },

  move: (id: number, placement: DecorationPlacement) =>
    adminRequest<LotDecorationDto>({ method: 'PUT', url: `${BASE}/decorations/${id}`, data: placement }),

  remove: (id: number) => adminRequest<void>({ method: 'DELETE', url: `${BASE}/decorations/${id}` }),

  /** URL đầy đủ để GLTFLoader tải thẳng (endpoint công khai). */
  modelUrl: (decoration: LotDecorationDto) => `${apiClient.defaults.baseURL ?? ''}${decoration.modelPath}`,
};
