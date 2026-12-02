import navOverview from './assets/icons/nav-overview.svg';
import { tr } from '@/i18n';
import navOperations from './assets/icons/nav-operations.svg';
import navFinance from './assets/icons/nav-finance.svg';
import navSupport from './assets/icons/nav-support.svg';
import navCommunications from './assets/icons/nav-communications.svg';
import navReports from './assets/icons/nav-reports.svg';
import navAccess from './assets/icons/nav-access.svg';

/** Asset icon Figma kèm kích thước gốc (đã gồm margin phải 8px tới nhãn). */
export interface AdminIconAsset {
  src: string;
  width: number;
  height: number;
}

export interface AdminTab {
  key: string;
  label: string;
  path: string;
  /** false = chưa có nguồn dữ liệu: ẩn khỏi menu, route hiện màn "This page isn't available yet". */
  available: boolean;
}

export interface AdminSection {
  key: string;
  label: string;
  path: string;
  icon: AdminIconAsset;
  tabs: AdminTab[];
}

const tab = (sectionPath: string, key: string, label: string, available = true): AdminTab => ({
  key,
  label,
  path: `${sectionPath}/${key}`,
  available,
});

/** Tab chưa có nguồn dữ liệu (P0-10): ẩn khỏi menu thay vì hiện bảng/bộ lọc giả. */
const NOT_YET = false;

/**
 * IA Admin Portal theo Figma "Admin Portal v1" (page 65:2): 7 mục sidebar → tab trên header.
 * URL: /admin/{section}/{tab}[/...detail].
 */
export const ADMIN_SECTIONS: AdminSection[] = [
  {
    key: 'overview',
    label: tr('Overview'),
    path: '/admin/overview',
    icon: { src: navOverview, width: 21.5, height: 13.5 },
    tabs: [tab('/admin/overview', 'dashboard', tr('Dashboard'))],
  },
  {
    key: 'operations',
    label: tr('Operations'),
    path: '/admin/operations',
    icon: { src: navOperations, width: 17.75, height: 13.5 },
    tabs: [
      tab('/admin/operations', 'partner-onboarding', tr('Partner Onboarding')),
      tab('/admin/operations', 'parking-lots', tr('Parking Lots')),
      tab('/admin/operations', 'capacity-config', tr('Capacity Config')),
      tab('/admin/operations', 'kyb-review', tr('KYB Review')),
      tab('/admin/operations', 'identity-review', tr('Identity Review')),
      tab('/admin/operations', 'lot-contracts', tr('Lot Contracts')),
      tab('/admin/operations', 'contract-templates', tr('Contract Templates')),
      tab('/admin/operations', 'users', tr('Users')),
      tab('/admin/operations', 'bookings', tr('Bookings'), NOT_YET),
      tab('/admin/operations', 'gate-activity', tr('Gate Activity')),
    ],
  },
  {
    key: 'finance',
    label: tr('Finance'),
    path: '/admin/finance',
    icon: { src: navFinance, width: 21.5, height: 15 },
    tabs: [
      tab('/admin/finance', 'settlements', tr('Settlements')),
      tab('/admin/finance', 'payouts', tr('Payouts')),
      tab('/admin/finance', 'commission', tr('Commission')),
      tab('/admin/finance', 'adjustments', tr('Adjustments')),
      tab('/admin/finance', 'transactions', tr('Transactions'), NOT_YET),
      tab('/admin/finance', 'refunds', tr('Refunds'), NOT_YET),
    ],
  },
  {
    key: 'support',
    label: tr('Support & Sanctions'),
    path: '/admin/support',
    icon: { src: navSupport, width: 21.5, height: 14.25 },
    tabs: [
      tab('/admin/support', 'disputes', tr('Disputes'), NOT_YET),
      tab('/admin/support', 'tickets', tr('Tickets'), NOT_YET),
      tab('/admin/support', 'sanctions', tr('Sanctions')),
      tab('/admin/support', 'risk-flags', tr('Risk Flags'), NOT_YET),
      tab('/admin/support', 'reviews', tr('Reviews')),
      tab('/admin/support', 'vouchers', tr('Vouchers'), NOT_YET),
    ],
  },
  {
    key: 'communications',
    label: tr('Communications'),
    path: '/admin/communications',
    icon: { src: navCommunications, width: 23, height: 15 },
    tabs: [
      tab('/admin/communications', 'send-notification', tr('Send notification')),
      tab('/admin/communications', 'templates', tr('Templates'), NOT_YET),
      tab('/admin/communications', 'send-history', tr('Send history'), NOT_YET),
      tab('/admin/communications', 'faq', tr('FAQ')),
      tab('/admin/communications', 'promotions', tr('Promotions'), NOT_YET),
    ],
  },
  {
    key: 'reports',
    label: tr('Reports'),
    path: '/admin/reports',
    icon: { src: navReports, width: 21.5, height: 13.5 },
    tabs: [
      tab('/admin/reports', 'revenue', tr('Revenue')),
      tab('/admin/reports', 'occupancy', tr('Occupancy'), NOT_YET),
      tab('/admin/reports', 'bookings', tr('Bookings'), NOT_YET),
      tab('/admin/reports', 'owner-performance', tr('Owner performance'), NOT_YET),
      tab('/admin/reports', 'exports', tr('Exports'), NOT_YET),
    ],
  },
  {
    key: 'access',
    label: tr('Access & Configuration'),
    path: '/admin/access',
    icon: { src: navAccess, width: 23.075, height: 15 },
    tabs: [
      tab('/admin/access', 'system-settings', tr('System Settings')),
      tab('/admin/access', 'feature-flags', tr('Feature Flags')),
      tab('/admin/access', 'roles-permissions', tr('Roles & Permissions')),
      tab('/admin/access', 'holidays', tr('Holidays')),
      tab('/admin/access', 'audit-log', tr('Audit Log')),
      tab('/admin/access', 'security-privacy', tr('Security & Privacy')),
    ],
  },
];

/**
 * Màn con (không phải tab) chưa có nguồn dữ liệu – route vẫn tồn tại nhưng hiện màn "not available yet".
 */
export const UNAVAILABLE_SUB_PATHS: readonly string[] = [
  '/admin/operations/bookings/monthly-passes',
  '/admin/access/security-privacy/security-events',
];

/** Cờ dev: localStorage "admin.showUnavailable" = "1" → vẫn hiện tab chưa có nguồn trong menu (chỉ khi chạy dev). */
export const SHOW_UNAVAILABLE_KEY = 'admin.showUnavailable';

export const showUnavailableTabs = (): boolean => {
  if (!import.meta.env.DEV) return false;
  try {
    return window.localStorage.getItem(SHOW_UNAVAILABLE_KEY) === '1';
  } catch {
    return false;
  }
};

/** Tab hiện trên menu của một nhóm. */
export const visibleTabs = (section: AdminSection): AdminTab[] =>
  showUnavailableTabs() ? section.tabs : section.tabs.filter((t) => t.available);

/** Tab đầu tiên dùng được của nhóm (đích của mục sidebar và nút "Back to <Group>"). */
export const firstTabPath = (section: AdminSection): string => (section.tabs.find((t) => t.available) ?? section.tabs[0]).path;

/** false khi đường dẫn trỏ vào tab hoặc màn con chưa có nguồn dữ liệu – dùng để không tạo link tới đó. */
export const isAdminPathAvailable = (path: string): boolean => {
  const pathname = path.split(/[?#]/)[0];
  if (UNAVAILABLE_SUB_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return false;
  const [, , sectionKey, tabKey, ...rest] = pathname.split('/');
  const section = ADMIN_SECTIONS.find((s) => s.key === sectionKey);
  const t = section?.tabs.find((x) => x.key === tabKey);
  // Trang chi tiết (vd. /operations/bookings/:code) có nguồn riêng, chỉ danh sách là chưa có.
  if (!t || rest.length > 0) return true;
  return t.available;
};

export const ADMIN_HOME_PATH = firstTabPath(ADMIN_SECTIONS[0]);

export interface AdminLocation {
  section: AdminSection;
  tab: AdminTab | null;
}

/** Xác định mục sidebar + tab đang mở từ pathname (/admin/{section}/{tab}/...). */
export const resolveAdminLocation = (pathname: string): AdminLocation | null => {
  const [, , sectionKey, tabKey] = pathname.split('/');
  const section = ADMIN_SECTIONS.find((s) => s.key === sectionKey);
  if (!section) return null;
  return { section, tab: section.tabs.find((t) => t.key === tabKey) ?? null };
};
