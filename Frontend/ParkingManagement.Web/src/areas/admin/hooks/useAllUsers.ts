import { adminUsersApi } from '@/api/adminUsersApi';
import type { AdminUserSummaryDto } from '@/types/adminUsers';
import type { UserRoleType } from '@/types/adminEnums';
import { useAdminQuery } from './useAdminQuery';

// shortcut: tải hết người dùng rồi lọc ở web (tối đa 20 trang × 100); đông hơn thì thêm tham số tìm kiếm ở API.
const MAX_PAGES = 20;

const loadAll = async (role?: UserRoleType): Promise<AdminUserSummaryDto[]> => {
  const users: AdminUserSummaryDto[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await adminUsersApi.list({ role, page, pageSize: 100 });
    users.push(...result.items);
    if (result.items.length === 0 || users.length >= result.totalCount) break;
  }
  return users;
};

/** Danh sách người dùng cho ô chọn người (theo tên / email thay vì gõ id). */
export const useAllUsers = (role?: UserRoleType) => useAdminQuery(() => loadAll(role), [role]);
