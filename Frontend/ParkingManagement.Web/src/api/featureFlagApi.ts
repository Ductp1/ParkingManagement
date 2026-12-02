import { apiClient } from './client';

export const featureFlagApi = {
  /** Key các tính năng đang bật (US-099: endpoint đọc trạng thái cờ, không cần đăng nhập). */
  enabled: async (): Promise<string[]> => {
    const response = await apiClient.get<Array<{ key: string; isEnabled: boolean }>>('/api/v1/admin/settings/feature-flags');
    if (!Array.isArray(response.data)) throw new Error('Phản hồi cờ tính năng không hợp lệ.');
    return response.data.filter((f) => f.isEnabled).map((f) => f.key);
  },
};
