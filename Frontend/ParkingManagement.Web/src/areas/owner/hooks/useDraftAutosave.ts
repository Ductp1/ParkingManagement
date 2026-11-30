import { useEffect, useRef, useState } from 'react';

/**
 * Tự lưu nháp khi người dùng đổi dữ liệu: chờ ngắn rồi lưu, và lưu ngay nếu rời trang khi còn thay đổi chưa gửi.
 * `loaded` = dữ liệu của `scope` đã nạp xong (lần đầu chỉ ghi mốc so sánh, không lưu); `enabled` = hồ sơ còn sửa được.
 * `save` nhận giá trị hiện tại và giá trị đã có trên server, để phân biệt "xóa" với "chưa từng nhập".
 */
export function useDraftAutosave<T>(options: {
  scope: number | null;
  value: T;
  loaded: boolean;
  enabled: boolean;
  save: (current: T, saved: T) => Promise<unknown>;
  delayMs?: number;
}) {
  const { scope, value, loaded, enabled, delayMs = 600 } = options;
  const saved = useRef<{ scope: number; key: string } | null>(null);
  const pending = useRef<(() => void) | null>(null);
  const saveRef = useRef(options.save);
  useEffect(() => {
    saveRef.current = options.save;
  });
  const [error, setError] = useState('');
  const key = JSON.stringify(value);

  useEffect(() => {
    pending.current = null;
    if (!loaded || scope === null) {
      saved.current = null;
      return undefined;
    }
    const base = saved.current;
    if (!base || base.scope !== scope) {
      saved.current = { scope, key };
      return undefined;
    }
    if (!enabled || base.key === key) return undefined;
    const run = () => {
      pending.current = null;
      saved.current = { scope, key };
      saveRef.current(JSON.parse(key) as T, JSON.parse(base.key) as T).then(
        () => setError(''),
        (err: unknown) => {
          saved.current = base; // lần đổi sau gửi lại cả phần chưa lưu được
          setError(err instanceof Error ? err.message : String(err));
        }
      );
    };
    pending.current = run;
    const timer = window.setTimeout(run, delayMs);
    return () => window.clearTimeout(timer);
  }, [scope, key, loaded, enabled, delayMs]);

  // Rời trang (ví dụ sang trình thiết kế sơ đồ) trước khi hết thời gian chờ: gửi ngay.
  useEffect(() => () => pending.current?.(), []);

  return { error };
}
