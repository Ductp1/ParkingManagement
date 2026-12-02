import { useEffect, useState } from 'react';
import { featureFlagApi } from '@/api/featureFlagApi';

/** Cờ có công tắc thật trên giao diện (backend chưa tự chặn khi tắt). */
export type FeatureKey = 'FEATURE_VNPAY' | 'FEATURE_AI_LPR';

const TTL_MS = 5 * 60 * 1000;
let cache: { at: number; keys: Promise<string[] | null> } | null = null;

const loadEnabled = () => {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    // Không đọc được cờ (service chưa chạy / lỗi mạng) → null = coi như bật, không làm mất chức năng; lần sau thử lại.
    cache = {
      at: Date.now(),
      keys: featureFlagApi.enabled().catch(() => {
        cache = null;
        return null;
      }),
    };
  }
  return cache.keys;
};

export const resetFeatureFlagCache = () => {
  cache = null;
};

/** true khi cờ đang bật, đang tải hoặc không đọc được. */
export const useFeatureFlag = (key: FeatureKey): boolean => {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    let alive = true;
    void loadEnabled().then((keys) => {
      if (alive) setEnabled(keys === null || keys.includes(key));
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return enabled;
};
