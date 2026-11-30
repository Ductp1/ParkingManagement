import { useCallback, useEffect, useRef, useState } from 'react';

interface Loaded<T> {
  key: string;
  data?: T;
  error?: string;
}

/** Tải dữ liệu theo khóa (null = chưa tải). Đang tải = chưa có kết quả đúng khóa hiện tại. */
export function useLoad<T>(load: () => Promise<T>, key: string | null) {
  const [state, setState] = useState<Loaded<T> | null>(null);
  const [round, setRound] = useState(0);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });
  const requestKey = key === null ? null : `${key}#${round}`;
  useEffect(() => {
    if (requestKey === null) return undefined;
    let alive = true;
    loader.current().then(
      (data) => alive && setState({ key: requestKey, data }),
      (err: unknown) => alive && setState({ key: requestKey, error: err instanceof Error ? err.message : String(err) })
    );
    return () => {
      alive = false;
    };
  }, [requestKey]);
  const current = state?.key === requestKey ? state : null;
  const reload = useCallback(() => setRound((r) => r + 1), []);
  return { data: current?.data, error: current?.error, reload };
}
