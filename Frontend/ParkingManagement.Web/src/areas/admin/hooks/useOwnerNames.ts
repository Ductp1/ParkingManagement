import { useOwnerAccounts } from '../pages/finance/settlements/useOwnerAccounts';
import { tr } from '@/i18n';

/** Tên chủ bãi theo mã hồ sơ; chưa tra được thì "Owner 12". */
export const useOwnerNames = (ownerProfileIds: ReadonlyArray<number | null | undefined>) => {
  const { byOwner } = useOwnerAccounts(ownerProfileIds.filter((id): id is number => typeof id === 'number'));
  return (id: number | null | undefined): string => (id ? (byOwner.get(id)?.ownerName ?? tr('Owner {0}', id)) : '—');
};
