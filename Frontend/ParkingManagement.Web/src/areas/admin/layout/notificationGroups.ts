import type { NotificationDto } from '@/types/notification';

/** Màn Admin mà thông báo trỏ tới (dataJson.adminPath). Chỉ nhận đường dẫn trong /admin/. */
export const adminPathOf = (n: NotificationDto): string | null => {
  try {
    const path = (JSON.parse(n.dataJson ?? '') as { adminPath?: unknown } | null)?.adminPath;
    return typeof path === 'string' && path.startsWith('/admin/') ? path : null;
  } catch {
    return null;
  }
};

export const NOTIFICATION_TABS = ['All', 'Partner', 'Lot KYB', 'Contracts', 'Risk'] as const;

export interface NotificationGroup {
  key: string;
  /** Thông báo mới nhất của nhóm (hiện tiêu đề, nội dung, đường dẫn). */
  latest: NotificationDto;
  /** Cả nhóm, mới nhất trước. */
  items: NotificationDto[];
  unread: NotificationDto[];
  /** Nhóm nghiệp vụ theo TemplateKey (Đối tác / KYB bãi / Hợp đồng / Rủi ro). */
  category: string;
}

const CATEGORY: [prefix: string, label: string][] = [
  ['PARTNER_', 'Partner'],
  ['KYB_', 'Lot KYB'],
  ['LOT_CONTRACT_', 'Contracts'],
  ['RISK_', 'Risk'],
];

export const categoryOf = (templateKey: string) => CATEGORY.find(([prefix]) => templateKey.startsWith(prefix))?.[1] ?? 'Other';

/**
 * Mục 15: gộp thông báo cùng một hồ sơ / bãi (cùng adminPath, bỏ #anchor) thành một dòng, như hộp thư gộp theo cuộc trò chuyện.
 * Thông báo không có đường dẫn đứng riêng. Thứ tự nhóm = thông báo mới nhất trước.
 */
export const groupNotifications = (items: NotificationDto[]): NotificationGroup[] => {
  const sorted = [...items].sort((a, b) => b.createdAtUtc.localeCompare(a.createdAtUtc) || b.id - a.id);
  const groups = new Map<string, NotificationDto[]>();
  for (const n of sorted) {
    const key = adminPathOf(n)?.split('#')[0] ?? `id:${n.id}`;
    groups.set(key, [...(groups.get(key) ?? []), n]);
  }
  return [...groups].map(([key, list]) => ({
    key,
    latest: list[0],
    items: list,
    unread: list.filter((n) => !n.isRead),
    category: categoryOf(list[0].templateKey),
  }));
};
