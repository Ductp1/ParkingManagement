import React from 'react';
import { tr } from '@/i18n';
import { useNavigate } from 'react-router-dom';
import { adminUsersApi } from '@/api/adminUsersApi';
import { UserRoleType } from '@/types/adminEnums';
import type { AdminUserSummaryDto } from '@/types/adminUsers';
import { ListScreen, QueryState } from '../../../components/PageLayout';
import { FilterColumn, FilterPanel } from '../../../components/FilterColumn';
import { CellStatus, CellTwoLine, CellView, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { Pagination } from '../../../components/Pagination';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { DEFAULT_PAGE_SIZE, useListParams } from '../../../hooks/useListParams';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatNumber } from '../../../utils/format';

const BASE = '/admin/operations/users';
const ROLES = Object.values(UserRoleType);
const isRole = (v: string): v is UserRoleType => (ROLES as string[]).includes(v);

const columns: DataTableColumn<AdminUserSummaryDto>[] = [
  { key: 'user', header: tr('User'), render: (r) => <CellTwoLine primary={r.fullName} secondary={r.email ?? '—'} /> },
  {
    key: 'roles',
    header: tr('Roles'),
    width: 220,
    render: (r) => (
      <CellTwoLine primary={r.roles.map(humanizeEnum).join(', ') || '—'} secondary={r.businessName ?? undefined} />
    ),
  },
  { key: 'status', header: tr('Status'), width: 170, render: (r) => <CellStatus value={r.status} /> },
  { key: 'actions', header: '', width: 74, render: (r) => <CellView to={`${BASE}/${r.id}`} /> },
];

/** Operations / Users / List (US-096): lọc theo vai trò + phân trang qua GET /api/v1/admin/users. */
export const UsersListPage: React.FC = () => {
  const navigate = useNavigate();
  const params = useListParams();
  const roleParam = params.get('role');
  const role = isRole(roleParam) ? roleParam : undefined;
  const page = params.page;

  const query = useAdminQuery(
    () => adminUsersApi.list({ role, page, pageSize: DEFAULT_PAGE_SIZE }),
    [role, page],
    (d) => d.items.length === 0
  );
  const total = query.data?.totalCount ?? null;

  return (
    <ListScreen
      title={tr('Users')}
      subtitle={total === null ? undefined : `${formatNumber(total)} ${total === 1 ? tr('user') : tr('users')}`}
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Role')}
            value={role ?? ''}
            onChange={(v) => params.set({ role: v || null })}
            options={[
              { value: '', label: tr('All'), count: !role ? total : undefined },
              ...ROLES.map((r) => ({ value: r, label: humanizeEnum(r), count: role === r ? total : undefined })),
            ]}
          />
        </FilterColumn>
      }
    >
      <DataTable
        columns={columns}
        rows={query.status === 'ready' ? query.data?.items ?? [] : []}
        rowKey={(r) => r.id}
        onRowClick={(r) => navigate(`${BASE}/${r.id}`)}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{
              emptyTitle: tr('No users found'),
              emptyMessage: tr('Try another role.'),
              errorTitle: tr('Could not load users'),
              service: 'UserService',
            }}
          />
        }
        footer={
          query.status === 'ready' &&
          query.data && <Pagination page={page} pageSize={query.data.pageSize} totalCount={query.data.totalCount} onPageChange={params.setPage} />
        }
      />
    </ListScreen>
  );
};
