import React, { useState } from 'react';
import { tr } from '@/i18n';
import { PersonName } from '../../../components/Names';
import { useNavigate } from 'react-router-dom';
import { adminPartnerOnboardingApi } from '@/api/adminPartnerOnboardingApi';
import { PartnerApplicationStatus } from '@/types/adminEnums';
import type { PartnerApplicationSummaryDto } from '@/types/adminPartnerOnboarding';
import { ListScreen, QueryState } from '../../../components/PageLayout';
import { FilterColumn, FilterPanel } from '../../../components/FilterColumn';
import { SearchBox, ToolbarRow } from '../../../components/Toolbar';
import { CellMono, CellMuted, CellStatus, CellText, CellTwoLine, CellView, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { Pagination } from '../../../components/Pagination';
import { AdminButton } from '../../../components/AdminButton';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { DEFAULT_PAGE_SIZE, useListParams } from '../../../hooks/useListParams';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatDateTime, formatNumber } from '../../../utils/format';
import { PARTNER_BASE as BASE } from './partnerFormat';
import { NewPartnerApplicationDialog } from './NewPartnerApplicationDialog';

const STATUSES = Object.values(PartnerApplicationStatus);
const isStatus = (v: string): v is PartnerApplicationStatus => (STATUSES as string[]).includes(v);

const columns: DataTableColumn<PartnerApplicationSummaryDto>[] = [
  { key: 'code', header: tr('Code'), width: 120, render: (r) => <CellMono>{r.code}</CellMono> },
  { key: 'business', header: tr('Business'), render: (r) => <CellTwoLine primary={r.businessName} secondary={tr('MST {0}', r.taxCode)} /> },
  { key: 'contact', header: tr('Contact'), render: (r) => <CellTwoLine primary={r.fullName} secondary={r.phone} /> },
  { key: 'lots', header: tr('Lots'), width: 60, render: (r) => <CellText>{r.lotCount}</CellText> },
  {
    key: 'status',
    header: tr('Status'),
    width: 150,
    render: (r) => <CellTwoLine primary={<CellStatus value={r.status} />} secondary={r.createdOwnerProfileId ? tr('Account issued') : undefined} />,
  },
  { key: 'reviewer', header: tr('Reviewer'), width: 160, render: (r) => <CellText><PersonName id={r.reviewerAdminId} /></CellText> },
  { key: 'updated', header: tr('Updated'), width: 123, render: (r) => <CellMuted>{formatDateTime(r.updatedAtUtc ?? r.createdAtUtc)}</CellMuted> },
  { key: 'actions', header: '', width: 74, render: (r) => <CellView to={`${BASE}/${r.id}`} /> },
];

/** Operations / Partner Onboarding / List (US-116, A1) – lọc trạng thái, tìm kiếm, phân trang qua AdminService. */
export const PartnerListPage: React.FC = () => {
  const navigate = useNavigate();
  const toast = useAdminToast();
  const [creating, setCreating] = useState(false);
  const params = useListParams();
  const statusParam = params.get('status');
  const status = isStatus(statusParam) ? statusParam : undefined;
  const search = params.get('q');
  const page = params.page;

  const query = useAdminQuery(
    () => adminPartnerOnboardingApi.list({ status, search: search || undefined, page, pageSize: DEFAULT_PAGE_SIZE }),
    [status, search, page],
    (d) => d.items.length === 0
  );
  const total = query.data?.totalCount ?? null;

  return (
    <ListScreen
      title={tr('Partner Onboarding')}
      subtitle={total === null ? undefined : tr('{0} applications', formatNumber(total))}
      actions={
        <AdminButton variant="onNavy" icon="plus" onClick={() => setCreating(true)}>
          {tr('New application')}
        </AdminButton>
      }
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Status')}
            value={status ?? ''}
            onChange={(v) => params.set({ status: v || null })}
            options={[
              { value: '', label: tr('All'), count: !status ? total : undefined },
              ...STATUSES.map((s) => ({ value: s, label: humanizeEnum(s), count: status === s ? total : undefined })),
            ]}
          />
        </FilterColumn>
      }
      toolbar={
        <ToolbarRow>
          <SearchBox placeholder={tr('Search code, business name, tax code, email, phone…')} width={360} value={search} onSearch={(q) => params.set({ q: q || null })} />
        </ToolbarRow>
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
              emptyTitle: tr('No partner applications'),
              emptyMessage: tr('Applications sent from the public “Become a partner” form, or entered here with New application, appear here.'),
              errorTitle: tr('Could not load applications'),
              service: 'AdminService',
            }}
          />
        }
        footer={
          query.status === 'ready' &&
          query.data && <Pagination page={page} pageSize={query.data.pageSize} totalCount={query.data.totalCount} onPageChange={params.setPage} />
        }
      />
      <NewPartnerApplicationDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={(app) => {
          toast.show({ type: 'success', title: tr('Application created'), message: tr('{0} · {1} is waiting for review.', app.code, app.businessName) });
          navigate(`${BASE}/${app.id}`);
        }}
      />
    </ListScreen>
  );
};
