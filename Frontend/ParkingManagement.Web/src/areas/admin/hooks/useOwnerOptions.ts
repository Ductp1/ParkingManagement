import { adminUsersApi } from '@/api/adminUsersApi';
import { UserRoleType } from '@/types/adminEnums';
import { useAdminQuery } from './useAdminQuery';

export interface OwnerOption {
  ownerProfileId: number;
  label: string;
}

/** Chủ bãi theo tên doanh nghiệp (mã hồ sơ chủ bãi chỉ có ở chi tiết người dùng; số chủ bãi nhỏ). */
export const useOwnerOptions = () =>
  useAdminQuery(async (): Promise<OwnerOption[]> => {
    const { items } = await adminUsersApi.list({ role: UserRoleType.LotOwner, page: 1, pageSize: 100 });
    const details = await Promise.all(items.map((u) => adminUsersApi.getById(u.id).catch(() => null)));
    return details
      .flatMap((d) => (d?.ownerProfile ? [{ ownerProfileId: d.ownerProfile.id, label: `${d.ownerProfile.businessName} · ${d.fullName}` }] : []))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  }, []);
