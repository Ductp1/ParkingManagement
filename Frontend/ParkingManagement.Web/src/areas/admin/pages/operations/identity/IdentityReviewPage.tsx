import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminKycApi } from '@/api/adminIdentityApi';
import { IDENTITY_PAGE_SIZE, type AdminKycItemDto } from '@/types/adminIdentity';
import { ListScreen, QueryState } from '../../../components/PageLayout';
import { Banner } from '../../../components/Banner';
import { AdminButton } from '../../../components/AdminButton';
import { AdminDrawer } from '../../../components/AdminDrawer';
import { ActionDialog } from '../../../components/ActionDialog';
import { DialogSummary } from '../../../components/AdminDialog';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { CellLink, CellMono, CellMuted, CellText, CellTwoLine, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { SimplePager } from '../../../components/SimplePager';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { useListParams } from '../../../hooks/useListParams';
import { formatDateTimeIct } from '../../../utils/format';
import { AuditTrailLink } from '../../../components/AuditTrailLink';
import { KYC_AUDIT_ENTITY, auditLogListLink } from '../../access/auditLogFormat';

export const IDENTITY_BASE = '/admin/operations/identity-review';

const DOCUMENT_LABEL: Record<string, string> = { CitizenId: tr('Citizen ID (CCCD)'), DriverLicense: tr('Driver licence') };
const documentLabel = (type: string) => DOCUMENT_LABEL[type] ?? type;

/** Thời gian chờ kể từ lúc gửi: "35 min", "5 h", "2 d". */
const waitingFor = (submittedAtUtc: string | null): string => {
  if (!submittedAtUtc) return '—';
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(submittedAtUtc).getTime()) / 60000));
  if (minutes < 60) return tr('{0} min', minutes);
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} d`;
};

type ReviewDialog = 'approve' | 'reject' | null;

/** Slide-over duyệt một hồ sơ: thông tin số CCCD đã che, nút Approve / Reject. */
const KycReviewDrawer: React.FC<{ item: AdminKycItemDto; onClose: () => void; onDone: () => void }> = ({ item, onClose, onDone }) => {
  const toast = useAdminToast();
  const [dialog, setDialog] = useState<ReviewDialog>(null);
  const summary = <DialogSummary title={item.fullName} subtitle={`${documentLabel(item.documentType)} · ${item.maskedNumber}`} />;

  const finish = (title: string, message: string) => {
    toast.show({ type: 'success', title, message });
    onDone();
  };

  return (
    <>
      <AdminDrawer
        open
        width={640}
        title={tr('Identity check · {0}', item.fullName)}
        description={tr('Submitted {0} · waiting {1}', formatDateTimeIct(item.submittedAtUtc), waitingFor(item.submittedAtUtc))}
        onClose={onClose}
      >
        <div className="adm-motion-fade flex flex-col gap-4">
          <section className="border border-(--admin-border-default) p-3">
            <DetailList>
              <DetailRow label={tr('Full name')}>{item.fullName}</DetailRow>
              <DetailRow label={tr('Document')}>{documentLabel(item.documentType)}</DetailRow>
              <DetailRow label={tr('Number')}>
                <span className="adm-type-body-mono">{item.maskedNumber}</span>
              </DetailRow>
              <DetailRow label={tr('Submitted')}>{formatDateTimeIct(item.submittedAtUtc)}</DetailRow>
              <DetailRow label={tr('User')}>
                <CellLink to={`/admin/operations/users/${item.userId}`}>{tr('Open account')}</CellLink>
              </DetailRow>
              {/* T-803: lịch sử duyệt / từ chối danh tính của người này trong Audit Log (US-100). */}
              <DetailRow label={tr('History')}>
                <CellLink to={auditLogListLink({ service: 'UserService', entity: KYC_AUDIT_ENTITY, entityId: String(item.userId) })}>{tr('View in audit log')}</CellLink>
              </DetailRow>
            </DetailList>
          </section>

          <Banner tone="info">
            {tr('Users verify with their 12-digit Citizen ID number through the VNeID link simulation. Check that the number belongs to the account holder before approving. The full number stays encrypted; only the last digits are shown.')}
          </Banner>

          <div className="flex flex-wrap justify-end gap-2 border-t border-(--admin-border-default) pt-4">
            <AdminButton variant="destructive" icon="x" onClick={() => setDialog('reject')}>
              {tr('Reject')}
            </AdminButton>
            <AdminButton icon="check" onClick={() => setDialog('approve')}>
              {tr('Approve')}
            </AdminButton>
          </div>
        </div>
      </AdminDrawer>

      <ActionDialog
        open={dialog === 'approve'}
        title={tr('Approve identity')}
        description={tr('The identity is marked verified. The user sees the account as verified.')}
        confirmLabel={tr('Approve')}
        onClose={() => setDialog(null)}
        onSubmit={async () => {
          await adminKycApi.approve(item.userId);
          finish(tr('Identity approved'), tr('{0} is now verified.', item.fullName));
        }}
      >
        {summary}
      </ActionDialog>

      <ActionDialog
        open={dialog === 'reject'}
        title={tr('Reject identity')}
        description={tr('The identity check is rejected. The document number is deleted; the user can submit again.')}
        confirmLabel={tr('Reject')}
        destructive
        field={{
          label: tr('Reason shown to the user'),
          required: true,
          requiredMessage: tr('A reason is required so the user knows what to fix.'),
          placeholder: tr('For example: the back side is blurred, please retake it in good light.'),
          maxLength: 500,
        }}
        onClose={() => setDialog(null)}
        onSubmit={async (reason) => {
          await adminKycApi.reject(item.userId, reason);
          finish(tr('Identity rejected'), tr('{0} was asked to resubmit.', item.fullName));
        }}
      >
        {summary}
      </ActionDialog>
    </>
  );
};

/** Operations / Identity Review (US-005): hàng chờ duyệt CCCD/GPLX của người dùng, sớm nhất lên trước. */
export const IdentityReviewPage: React.FC = () => {
  const params = useListParams();
  const page = params.page;
  const openUserId = Number(params.get('user')) || null;

  const query = useAdminQuery(() => adminKycApi.listPending(page), [page], (d) => d.length === 0);
  const rows = query.status === 'ready' ? query.data ?? [] : [];
  const open = rows.find((r) => r.userId === openUserId) ?? null;

  const columns: DataTableColumn<AdminKycItemDto>[] = [
    {
      key: 'user',
      header: tr('User'),
      render: (r) => <CellTwoLine primary={r.fullName} secondary={<CellLink to={`/admin/operations/users/${r.userId}`}>{tr('Open account')}</CellLink>} />,
    },
    { key: 'doc', header: tr('Document'), width: 170, render: (r) => <CellText>{documentLabel(r.documentType)}</CellText> },
    { key: 'number', header: tr('Number'), width: 160, render: (r) => <CellMono>{r.maskedNumber}</CellMono> },
    { key: 'submitted', header: tr('Submitted'), width: 150, render: (r) => <CellMuted>{formatDateTimeIct(r.submittedAtUtc)}</CellMuted> },
    { key: 'waiting', header: tr('Waiting'), width: 90, render: (r) => <CellText>{waitingFor(r.submittedAtUtc)}</CellText> },
    {
      key: 'actions',
      header: '',
      width: 90,
      render: (r) => (
        <AdminButton variant="ghost" onClick={(e) => { e.stopPropagation(); params.set({ user: r.userId }); }}>
          {tr('Review')}
        </AdminButton>
      ),
    },
  ];

  const subtitle =
    query.status === 'ready' ? tr('{0} waiting on page {1}', rows.length, page) : query.status === 'empty' ? tr('Queue is clear') : '—';

  return (
    <ListScreen
      title={tr('Identity Review')}
      subtitle={subtitle}
      actions={
        <>
          {/* T-803: mọi quyết định KYC trong Audit Log (US-100). */}
          <AuditTrailLink to={auditLogListLink({ service: 'UserService', entity: KYC_AUDIT_ENTITY })} />
          <AdminButton variant="onNavy" icon="refresh" onClick={query.refetch}>
            {tr('Refresh')}
          </AdminButton>
        </>
      }
      top={
        <Banner tone="info">
          {tr('Citizen ID verifications submitted through the VNeID link. Numbers are stored encrypted and shown masked.')}
        </Banner>
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.userId}
        selectedKey={openUserId}
        onRowClick={(r) => params.set({ user: r.userId })}
        busy={query.isFetching && query.data !== null}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{
              emptyTitle: tr('No identity checks waiting'),
              emptyMessage: tr('Submissions appear here when a user sends their Citizen ID or driver licence from Account → Identity.'),
              errorTitle: tr('Could not load identity checks'),
              service: 'UserService',
            }}
          />
        }
        footer={
          (query.status === 'ready' || (query.status === 'empty' && page > 1)) && (
            <SimplePager page={page} pageSize={IDENTITY_PAGE_SIZE} rowCount={rows.length} onPageChange={params.setPage} />
          )
        }
      />

      {open && (
        <KycReviewDrawer
          key={open.userId}
          item={open}
          onClose={() => params.set({ user: null })}
          onDone={() => {
            params.set({ user: null });
            query.refetch();
          }}
        />
      )}
    </ListScreen>
  );
};
