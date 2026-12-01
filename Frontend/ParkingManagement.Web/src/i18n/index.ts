import { VI_ADMIN } from './vi/admin';

export type Lang = 'en' | 'vi';
const STORAGE_KEY = 'lang';

const read = (): Lang => {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'vi' ? 'vi' : 'en';
  } catch {
    return 'en';
  }
};

/** Đọc một lần khi tải trang: đổi ngôn ngữ thì tải lại, nên hằng số cấp module cũng đổi theo. */
export const lang: Lang = read();

export const setLang = (next: Lang) => {
  localStorage.setItem(STORAGE_KEY, next);
  window.location.reload();
};

/** Khoá là chuỗi tiếng Anh; {0}, {1}… là tham số. Thiếu bản dịch → giữ tiếng Anh. */
export const translate = (dictionary: Record<string, string> | null, en: string, args: unknown[]): string => {
  const text = dictionary?.[en] ?? en;
  return args.length === 0 ? text : text.replace(/\{(\d+)\}/g, (all, i: string) => (Number(i) < args.length ? String(args[Number(i)]) : all));
};

export const tr = (en: string, ...args: unknown[]): string => translate(lang === 'vi' ? VI_ADMIN : null, en, args);
