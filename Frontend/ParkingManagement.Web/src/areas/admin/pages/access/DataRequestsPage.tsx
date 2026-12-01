import React, { useState } from 'react';
import { tr } from '@/i18n';
import { PersonName } from '../../components/Names';
import { usePersonNames } from '../../hooks/usePersonNames';
import { adminDataRequestsApi } from '@/api/adminIdentityApi';
import { DataRequestStatus, DataRequestType } from '@/types/adminEnums';
import { IDENTITY_PAGE_SIZE, type AdminDataRequestDto } from '@/types/adminIdentity';
import { ListScreen, QueryState } from '../../components/PageLayout';
import { Banner } from '../../components/Banner';
import { AdminButton } from '../../components/AdminButton';
import { AdminDrawer } from '../../components/AdminDrawer';
import { ActionDialog } from '../../components/ActionDialog';
import { DialogSummary } from '../../components/AdminDialog';
import { DetailList, DetailRow } from '../../components/DetailRow';
import { FilterColumn, FilterPanel } from '../../components/FilterColumn';
import { StatusIndicator } from '../../components/StatusIndicator';
import { SubTabs, type SubTab } from '../../components/SubTabs';
import { CellLink, CellMono, CellMuted, CellStatus, CellText, DataTable, type DataTableColumn } from '../../components/DataTable';
import { SimplePager } from '../../components/SimplePager';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useAdminToast } from '../../hooks/useAdminToast';
import { useListParams } from '../../hooks/useListParams';
import { humanizeEnum } from '../../utils/enumLabels';
import { formatDateTimeIct, orEmpty } from '../../utils/format';
import { AuditTrailLink } from '../../components/AuditTrailLink';
import { DSR_AUDIT_ENTITY, auditLogListLink } from './auditLogFormat';

const STATUSES = Object.values(DataRequestStatus);
const TYPES = Object.values(DataRequestType);
const isStatus = (v: string): v is DataRequestStatus => (STATUSES as string[]).includes(v);
const isType = (v: string): v is DataRequestType => (TYPES as string[]).includes(v);

const requestCode = (id: number) => `DSR-${String(id).padStart(5, '0')}`;
const isOpen = (r: AdminDataRequestDto) => r.status === DataRequestStatus.Submitted || r.status === DataRequestStatus.InProgress;
const isOverdue = (r: AdminDataRequestDto) => isOpen(r) && new Date(r.dueAtUtc).getTime() < Date.now();

/** Mô tả ngắn từng loại yêu cầu để người duyệt biết cần làm gì. */
const TYPE_HELP: Record<string, string> = {
  Export: tr('The user downloads the export themselves after re-entering their password; the request completes on download.'),
  Access: tr('The user views their data from Account → My data; no admin action is needed.'),
  Correction: tr('Fix the data the user described, then mark the request as corrected with a note of what changed.'),
  Deletion: tr('Approving anonymises the account: name, email, phone, avatar and identity documents are erased and every session is signed out.'),
  WithdrawConsent: tr('Record the withdrawal and reject with a note if it cannot be honoured.'),
};

type HandleDialog = 'approveDeletion' | 'complete' | 'reject' | null;

const DataRequestDrawer: React.FC<{ request: AdminDataRequestDto; onClose: () => void; onDone: () => void }> = ({ request, onClose, onDone }) => {
  const toast = useAdminToast();
  const [dialog, setDialog] = useState<HandleDialog>(null);
  const open = isOpen(request);
  const code = requestCode(request.id);
  const nameOf = usePersonNames([request.userId]);
  const summary = <DialogSummary title={`${code} · ${humanizeEnum(request.type)}`} subtitle={tr('{0} · due {1}', nameOf(request.userId), formatDateTimeIct(request.dueAtUtc))} />;

  const finish = (title: string, message: string) => {
    toast.show({ type: 'success', title, message });
    onDone();
  };

  return (
    <>
      <AdminDrawer
        open
        width={560}
        title={code}
        description={tr('{0} request · created {1}', humanizeEnum(request.type), formatDateTimeIct(request.createdAtUtc))}
        onClose={onClose}
      >
        <div className="adm-motion-fade flex flex-col gap-4">
          {isOverdue(request) && <Banner tone="danger">{tr('Past the legal deadline (')}{formatDateTimeIct(request.dueAtUtc)}{tr('). Handle this request first.')}</Banner>}

          <section className="border border-(--admin-border-default) p-3">
            <DetailList>
              <DetailRow label={tr('Status')}>
                <StatusIndicator value={request.status} />
              </DetailRow>
              <DetailRow label={tr('User')}>
                <CellLink to={`/admin/operations/users/${request.userId}`}>{nameOf(request.userId)}</CellLink>
              </DetailRow>
              <DetailRow label={tr('Type')}>{humanizeEnum(request.type)}</DetailRow>
              <DetailRow label={tr('Created')}>{formatDateTimeIct(request.createdAtUtc)}</DetailRow>
              <DetailRow label={tr('Due')}>{formatDateTimeIct(request.dueAtUtc)}</DetailRow>
              <DetailRow label={tr('Completed')}>{formatDateTimeIct(request.completedAtUtc)}</DetailRow>
              <DetailRow label={tr('Handled by')}><PersonName id={request.handledByUserId} /></DetailRow>
              <DetailRow label={tr('Note')}>{orEmpty(request.resultNote)}</DetailRow>
              {/* T-803: lịch sử xử lý yêu cầu trong Audit Log (US-100). */}
              <DetailRow label={tr('History')}>
                <CellLink to={auditLogListLink({ service: 'UserService', entity: DSR_AUDIT_ENTITY, entityId: String(request.id) })}>{tr('View in audit log')}</CellLink>
              </DetailRow>
            </DetailList>
          </section>

          {TYPE_HELP[request.type] && <Banner tone="info">{TYPE_HELP[request.type]}</Banner>}

          {open && (
            <div className="flex flex-wrap justify-end gap-2 border-t border-(--admin-border-default) pt-4">
              <AdminButton variant="secondary" icon="x" onClick={() => setDialog('reject')}>
                {tr('Reject')}
              </AdminButton>
              {request.type === DataRequestType.Correction && (
                <AdminButton icon="check" onClick={() => setDialog('complete')}>
                  {tr('Mark corrected')}
                </AdminButton>
              )}
              {request.type === DataRequestType.Deletion && (
                <AdminButton variant="destructive" icon="trash" onClick={() => setDialog('approveDeletion')}>
                  {tr('Approve deletion')}
                </AdminButton>
              )}
            </div>
          )}
        </div>
      </AdminDrawer>

      <ActionDialog
        open={dialog === 'approveDeletion'}
        title={tr('Approve deletion')}
        description={tr('The account is anonymised and locked, every session and pending OTP is revoked, staff assignments are removed. This cannot be undone.')}
        confirmLabel={tr('Anonymise account')}
        destructive
        field={{ label: tr('Internal note'), placeholder: tr('Optional'), maxLength: 1000 }}
        onClose={() => setDialog(null)}
        onSubmit={async (note) => {
          await adminDataRequestsApi.approveDeletion(request.id, note);
          finish(tr('Account anonymised'), tr('{0} completed; {1} can no longer sign in.', code, nameOf(request.userId)));
        }}
      >
        {summary}
        <Banner tone="warning">{tr('Admin accounts and lot owners who have not finished leaving the platform cannot be anonymised.')}</Banner>
      </ActionDialog>

      <ActionDialog
        open={dialog === 'complete'}
        title={tr('Mark as corrected')}
        description={tr('The request is marked completed. The user sees your note on their request.')}
        confirmLabel={tr('Mark corrected')}
        field={{
          label: tr('What was changed'),
          required: true,
          requiredMessage: tr('Describe what you corrected.'),
          placeholder: tr('For example: date of birth changed from 01/02 to 02/01/1998.'),
          maxLength: 1000,
        }}
        onClose={() => setDialog(null)}
        onSubmit={async (note) => {
          await adminDataRequestsApi.completeCorrection(request.id, note);
          finish(tr('Request completed'), tr('{0} marked as corrected.', code));
        }}
      >
        {summary}
      </ActionDialog>

      <ActionDialog
        open={dialog === 'reject'}
        title={tr('Reject request')}
        description={tr('The request is rejected. The user sees the reason on their request.')}
        confirmLabel={tr('Reject')}
        destructive
        field={{
          label: tr('Reason shown to the user'),
          required: true,
          requiredMessage: tr('A reason is required.'),
          maxLength: 1000,
        }}
        onClose={() => setDialog(null)}
        onSubmit={async (note) => {
          await adminDataRequestsApi.reject(request.id, note);
          finish(tr('Request rejected'), tr('{0} was rejected.', code));
        }}
      >
        {summary}
      </ActionDialog>
    </>
  );
};

/**
 * Access & Configuration / Security & Privacy / Data subject requests (US-007, Nghị định 13/2023):
 * lọc theo trạng thái + loại, hạn xử lý theo luật, duyệt xóa / hoàn tất sửa / từ chối.
 */
export const DataRequestsPage: React.FC<{ subTabs: SubTab[] }> = ({ subTabs }) => {
  const params = useListParams();
  const page = params.page;
  const statusParam = params.get('status');
  const typeParam = params.get('type');
  const status = isStatus(statusParam) ? statusParam : undefined;
  const type = isType(typeParam) ? typeParam : undefined;
  const openId = Number(params.get('request')) || null;

  const query = useAdminQuery(() => adminDataRequestsApi.list({ status, type, page }), [status, type, page], (d) => d.length === 0);
  const rows = query.status === 'ready' ? query.data ?? [] : [];
  const open = rows.find((r) => r.id === openId) ?? null;
  const overdue = rows.filter(isOverdue).length;

  const columns: DataTableColumn<AdminDataRequestDto>[] = [
    { key: 'id', header: tr('Request'), width: 110, render: (r) => <CellMono>{requestCode(r.id)}</CellMono> },
    { key: 'user', header: tr('User'), width: 110, render: (r) => <CellLink to={`/admin/operations/users/${r.userId}`}><PersonName id={r.userId} /></CellLink> },
    { key: 'type', header: tr('Type'), width: 140, render: (r) => <CellText>{humanizeEnum(r.type)}</CellText> },
    { key: 'status', header: tr('Status'), width: 120, render: (r) => <CellStatus value={r.status} /> },
    { key: 'created', header: tr('Created'), width: 150, render: (r) => <CellMuted>{formatDateTimeIct(r.createdAtUtc)}</CellMuted> },
    {
      key: 'due',
      header: tr('Due'),
      width: 160,
      render: (r) =>
        isOverdue(r) ? (
          <StatusIndicator value="Overdue" tone="danger" label={tr('Overdue · {0}', formatDateTimeIct(r.dueAtUtc))} />
        ) : (
          <CellMuted>{formatDateTimeIct(r.dueAtUtc)}</CellMuted>
        ),
    },
    { key: 'handled', header: tr('Handled by'), width: 110, render: (r) => <CellText><PersonName id={r.handledByUserId} /></CellText> },
    {
      key: 'actions',
      header: '',
      width: 90,
      render: (r) => (
        <AdminButton variant="ghost" onClick={(e) => { e.stopPropagation(); params.set({ request: r.id }); }}>
          {isOpen(r) ? tr('Handle') : tr('View')}
        </AdminButton>
      ),
    },
  ];

  const subtitle =
    query.status === 'ready'
      ? tr('{0} on page {1}{2}', rows.length, page, overdue > 0 ? tr(' · {0} overdue', overdue) : '')
      : query.status === 'empty'
        ? tr('No requests match')
        : '—';

  return (
    <ListScreen
      title={tr('Security & Privacy')}
      subtitle={subtitle}
      actions={
        <>
          {/* T-803: mọi thao tác trên yêu cầu dữ liệu cá nhân trong Audit Log (US-100). */}
          <AuditTrailLink to={auditLogListLink({ service: 'UserService', entity: DSR_AUDIT_ENTITY })} />
          <AdminButton variant="onNavy" icon="refresh" onClick={query.refetch}>
            {tr('Refresh')}
          </AdminButton>
        </>
      }
      top={
        <>
          <SubTabs tabs={subTabs} />
          <Banner tone="info">{tr('Personal-data requests under Decree 13/2023. Due is the legal deadline; oldest deadlines are listed first.')}</Banner>
        </>
      }
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Request status')}
            value={status ?? ''}
            onChange={(v) => params.set({ status: v || null })}
            options={[{ value: '', label: tr('All') }, ...STATUSES.map((s) => ({ value: s, label: humanizeEnum(s) }))]}
          />
          <FilterPanel
            title={tr('Request type')}
            value={type ?? ''}
            onChange={(v) => params.set({ type: v || null })}
            options={[{ value: '', label: tr('Any') }, ...TYPES.map((t) => ({ value: t, label: humanizeEnum(t) }))]}
          />
        </FilterColumn>
      }
    >
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        selectedKey={openId}
        onRowClick={(r) => params.set({ request: r.id })}
        busy={query.isFetching && query.data !== null}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{
              emptyTitle: tr('No data requests'),
              emptyMessage: tr('Requests appear when a user asks to export, correct or delete their data from Account → My data.'),
              errorTitle: tr('Could not load data requests'),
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
        <DataRequestDrawer
          key={open.id}
          request={open}
          onClose={() => params.set({ request: null })}
          onDone={() => {
            params.set({ request: null });
            query.refetch();
          }}
        />
      )}
    </ListScreen>
  );
};
