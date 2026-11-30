/** Kiểu dùng chung của trình thiết kế sơ đồ phía chủ bãi – cùng ngôn ngữ với trang "Bãi đỗ & Sơ đồ". */
export const buttonClass = (variant: 'primary' | 'secondary' | 'ghost' | 'danger' = 'primary') =>
  `inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
    {
      primary: 'bg-blue-600 text-white enabled:hover:bg-blue-700',
      secondary: 'border border-blue-200 bg-white text-blue-600 enabled:hover:bg-blue-50',
      ghost: 'text-slate-600 enabled:hover:bg-slate-100',
      danger: 'bg-rose-600 text-white enabled:hover:bg-rose-700',
    }[variant]
  }`;

export const toggleClass = (active: boolean) =>
  `h-9 rounded-xl px-3.5 text-xs font-bold transition-colors cursor-pointer sm:text-sm ${
    active ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600 hover:bg-white/60 hover:text-slate-900'
  }`;

export const toggleGroupClass = 'flex w-fit flex-wrap items-center gap-1 rounded-2xl border border-slate-200/80 bg-slate-100/90 p-1.5';
export const cardClass = 'rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5';
export const inputClass = 'h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-hidden';
export const labelClass = 'flex flex-col gap-1 text-xs font-bold text-slate-700';

/** Lưới 2D / 3D dùng biến màu --admin-*: gán bảng màu của cổng chủ bãi, không nạp theme Admin. */
export const OWNER_GRID_VARS = {
  '--admin-surface-page': '#f8fafc',
  '--admin-surface-card': '#ffffff',
  '--admin-border-default': '#cbd5e1',
  '--admin-text-primary': '#0f172a',
  '--admin-text-secondary': '#475569',
  '--admin-brand-navy-900': '#1d4ed8',
  '--admin-status-success': '#16a34a',
  '--admin-status-danger': '#dc2626',
} as React.CSSProperties;
