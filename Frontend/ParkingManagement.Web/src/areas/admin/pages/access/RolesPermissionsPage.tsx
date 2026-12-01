import React from 'react';
import { tr } from '@/i18n';
import { adminUsersApi } from '@/api/adminUsersApi';
import { UserRoleType } from '@/types/adminEnums';
import { AdminTitleBar } from '../../layout/AdminTitleBar';
import { CellLink } from '../../components/DataTable';
import { Panel } from '../../components/Panel';
import { QueryState } from '../../components/PageLayout';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { formatNumber } from '../../utils/format';

interface RoleInfo {
  name: string;
  portal: string;
  howToGet: string;
  can: string[];
}

/** Mô tả quyền viết tay theo phân quyền đang chạy; đổi quyền ở backend thì sửa ở đây. */
export const ROLE_INFO: Record<UserRoleType, RoleInfo> = {
  Driver: {
    name: tr('Driver'),
    portal: tr('Driver portal'),
    howToGet: tr('Signs up on their own.'),
    can: [
      tr('Find parking lots nearby and see free spaces'),
      tr('Book a space and pay for it'),
      tr('Change, extend or cancel a booking'),
      tr('Manage their own vehicles and profile'),
      tr('Send complaints and review lots'),
    ],
  },
  LotOwner: {
    name: tr('Lot owner'),
    portal: tr('Owner portal'),
    howToGet: tr('Account issued after an administrator approves the partner application, or sign-up as an owner.'),
    can: [
      tr('Register parking lots and submit business verification'),
      tr('Draw floor layouts and set capacity and opening hours'),
      tr('Set price lists'),
      tr('Invite staff and plan shifts'),
      tr('Review bookings, revenue and settlements of their own lots'),
      tr('Reply to reviews and complaints'),
    ],
  },
  Staff: {
    name: tr('Gate staff'),
    portal: tr('Gate console'),
    howToGet: tr('Invited by a lot owner.'),
    can: [
      tr('Start and end their shift, hand over cash'),
      tr('Check vehicles in and out at the assigned lot'),
      tr('Collect cash at the exit'),
      tr('Cancel no-show bookings and record gate incidents'),
    ],
  },
  Admin: {
    name: tr('Administrator'),
    portal: tr('Admin portal'),
    howToGet: tr('Created by the system team only.'),
    can: [
      tr('Approve partners, parking lots and identity documents'),
      tr('Suspend accounts and apply sanctions'),
      tr('Run settlements, payouts and commission'),
      tr('Moderate reviews and send notifications'),
      tr('Change system settings and read the audit log'),
    ],
  },
};

const ROLES = Object.values(UserRoleType);

/** Access & Configuration / Roles & Permissions (chỉ đọc): mỗi vai trò được làm gì, ở đâu, bao nhiêu người. */
export const RolesPermissionsPage: React.FC = () => {
  // Số người mỗi vai trò = totalCount của GET /api/v1/admin/users?role=.
  const counts = useAdminQuery(async () => {
    const pages = await Promise.all(ROLES.map((role) => adminUsersApi.list({ role, page: 1, pageSize: 1 })));
    return Object.fromEntries(ROLES.map((r, i) => [r, pages[i].totalCount])) as Record<UserRoleType, number>;
  }, []);

  return (
    <>
      <AdminTitleBar title={tr('Roles & Permissions')} subtitle={tr('What each kind of account can do')} />
      {counts.status !== 'ready' && counts.status !== 'loading' && (
        <QueryState
          status={counts.status}
          error={counts.error}
          onRetry={counts.refetch}
          bare={false}
          copy={{ emptyTitle: '', emptyMessage: '', errorTitle: tr('Could not load role counts'), service: 'UserService' }}
        />
      )}
      <div className="grid grid-cols-1 gap-3 p-4 lg:grid-cols-2">
        {ROLES.map((role) => {
          const info = ROLE_INFO[role];
          const count = counts.status === 'ready' ? counts.data?.[role] : undefined;
          return (
            <Panel key={role} title={info.name}>
              <div className="adm-type-body-default flex flex-col gap-2 text-(--admin-text-primary)">
                <CellLink to={`/admin/operations/users?role=${role}`}>
                  {count === undefined ? tr('View accounts') : `${formatNumber(count)} ${count === 1 ? tr('account') : tr('accounts')}`}
                </CellLink>
                <p className="m-0 text-(--admin-text-secondary)">
                  <span>{tr('Uses:')}{' '}</span>
                  <span>{info.portal}</span>
                </p>
                <p className="m-0 text-(--admin-text-secondary)">{info.howToGet}</p>
                <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
                  {info.can.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </Panel>
          );
        })}
      </div>
    </>
  );
};
