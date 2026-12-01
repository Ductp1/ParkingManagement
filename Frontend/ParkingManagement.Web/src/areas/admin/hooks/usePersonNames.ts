import { useEffect, useState } from 'react';
import { tr } from '@/i18n';
import { adminUsersApi } from '@/api/adminUsersApi';

/** Tên người dùng đã tra trong phiên làm việc: mỗi id chỉ gọi API một lần; lỗi thì lần sau tra lại. */
const cache = new Map<number, Promise<string | null>>();
const resolved = new Map<number, string>();

const load = (id: number): Promise<string | null> => {
  let pending = cache.get(id);
  if (!pending) {
    pending = Promise.resolve()
      .then(() => adminUsersApi.getById(id))
      .then(
        (u) => {
          if (u?.fullName) resolved.set(id, u.fullName);
          return u?.fullName ?? null;
        },
        () => {
          cache.delete(id);
          return null;
        }
      );
    cache.set(id, pending);
  }
  return pending;
};

export const resetPersonNameCache = () => {
  cache.clear();
  resolved.clear();
};

/** Trả hàm hiển thị tên: có tên thì dùng tên, chưa tra được thì "User 5"; không có id thì "—". */
export const usePersonNames = (ids: ReadonlyArray<number | null | undefined>) => {
  const wanted = [...new Set(ids.filter((id): id is number => typeof id === 'number' && id > 0))].sort((a, b) => a - b);
  const key = wanted.join(',');
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!key) return;
    let alive = true;
    void Promise.all(key.split(',').map((id) => load(Number(id)))).then(() => alive && setVersion((v) => v + 1));
    return () => {
      alive = false;
    };
  }, [key]);

  return (id: number | null | undefined): string => (id ? (resolved.get(id) ?? tr('User {0}', id)) : '—');
};
