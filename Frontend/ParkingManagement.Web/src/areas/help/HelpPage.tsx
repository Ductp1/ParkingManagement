import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAppSelector } from '@/store';
import type { UserRole } from '@/types/auth';
import { helpSections, type HelpLang } from './helpContent';
import { HelpBody } from './HelpMarkdown';

const ROLES: Array<{ id: UserRole; vi: string; en: string }> = [
  { id: 'Driver', vi: 'Tài xế', en: 'Driver' },
  { id: 'Owner', vi: 'Chủ bãi', en: 'Lot owner' },
  { id: 'Staff', vi: 'Nhân viên cổng', en: 'Gate staff' },
];

const storedLang = (): HelpLang | null => {
  const value = localStorage.getItem('lang');
  return value === 'vi' || value === 'en' ? value : null;
};

const chip = (active: boolean) =>
  `cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold ${active ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'}`;

/** Hướng dẫn sử dụng theo vai trò đăng nhập (tài xế, chủ bãi, nhân viên); quản trị viên xem trong cổng quản trị. */
export const HelpPage: React.FC = () => {
  const user = useAppSelector((state) => state.auth.user);
  const roles: UserRole[] = user?.roles?.length ? user.roles : user ? [user.role] : ['Driver'];
  // Tài khoản nhiều vai trò: mở phần "cao" nhất trước.
  const own = (['Owner', 'Staff', 'Driver'] as const).find((r) => roles.includes(r)) ?? 'Driver';
  const visible = ROLES.filter((r) => roles.includes(r.id));

  const [role, setRole] = useState<UserRole>(own);
  // Các cổng này mặc định tiếng Việt; lựa chọn đã lưu được ưu tiên.
  const [lang, setLang] = useState<HelpLang>(() => storedLang() ?? 'vi');
  const sections = helpSections(lang, role);

  if (roles.includes('Admin')) return <Navigate to="/admin/overview/dashboard?guide=start" replace />;

  return (
    <div lang={lang} className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-2xl font-extrabold text-slate-900">{lang === 'vi' ? 'Hướng dẫn sử dụng' : 'User guide'}</h1>
        <div className="flex gap-1">
          {(['vi', 'en'] as const).map((code) => (
            <button key={code} type="button" aria-pressed={lang === code} className={chip(lang === code)} onClick={() => setLang(code)}>
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {visible.length > 1 && (
        <div role="group" aria-label={lang === 'vi' ? 'Vai trò' : 'Role'} className="flex flex-wrap gap-2">
          {visible.map((r) => (
            <button key={r.id} type="button" aria-pressed={role === r.id} className={chip(role === r.id)} onClick={() => setRole(r.id)}>
              {r[lang]}
            </button>
          ))}
        </div>
      )}

      <nav aria-label={lang === 'vi' ? 'Mục lục' : 'Contents'} className="rounded-xl border border-slate-200 bg-white p-4">
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {sections.map((s, i) => (
            <li key={s.title}>
              <a href={`#guide-${i}`} className="text-sm font-semibold text-blue-700 hover:underline">
                {s.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {sections.map((s, i) => (
        // key theo vai trò + ngôn ngữ: ảnh đã ẩn của mục trước không dính sang mục mới.
        <section key={`${role}-${lang}-${i}`} id={`guide-${i}`} className="flex scroll-mt-28 flex-col gap-3">
          <h2 className="m-0 text-lg font-bold text-slate-900">{s.title}</h2>
          <HelpBody lines={s.lines} />
        </section>
      ))}
    </div>
  );
};
