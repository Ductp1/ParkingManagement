import React from 'react';
import { tr } from '@/i18n';
import { useParams } from 'react-router-dom';
import { adminAuditLogsApi } from '@/api/adminAuditLogsApi';
import { AdminTitleBar } from '../../layout/AdminTitleBar';
import { DetailColumns, QueryState } from '../../components/PageLayout';
import { Panel } from '../../components/Panel';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useAdminBreadcrumb } from '../../hooks/useAdminBreadcrumb';
import { formatDateTimeIct } from '../../utils/format';
import { AuditChangesTable, AuditEntryList, AuditRelatedLinks, AuditTechnicalDetails } from './AuditLogDetailParts';
import { actionLabel } from './auditLabels';

/** Access & Configuration / Audit Log / Detail (US-100): GET /api/v1/admin/audit-logs/{id} – chỉ đọc. */
export const AuditLogDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const auditId = /^[1-9]\d*$/.test(id) ? Number(id) : null;
  const query = useAdminQuery(auditId !== null ? () => adminAuditLogsApi.getById(auditId) : null, [auditId]);
  const log = query.data;
  useAdminBreadcrumb(log ? actionLabel(log.action) : null);

  if (!log) {
    return (
      <>
        <AdminTitleBar title={tr('Audit Log')} />
        <QueryState
          status={auditId === null ? 'empty' : query.status}
          error={query.error}
          onRetry={query.refetch}
          bare={false}
          copy={{ emptyTitle: tr('Audit entry not found'), emptyMessage: tr('Go back to the list.'), errorTitle: tr('Could not load the audit entry'), service: 'AdminService' }}
        />
      </>
    );
  }

  return (
    <div className="adm-motion-fade flex flex-col gap-4">
      <AdminTitleBar title={actionLabel(log.action)} subtitle={tr('{0} · cannot be edited or deleted', formatDateTimeIct(log.createdAtUtc))} />
      <DetailColumns
        main={
          <>
            <Panel title={tr('Details')}>
              <AuditEntryList log={log} />
            </Panel>
            <Panel title={tr('Changed fields')} description={tr('Before and after · sensitive values masked')} padded={false}>
              <AuditChangesTable changes={log.changes} />
            </Panel>
            <AuditTechnicalDetails log={log} />
          </>
        }
        side={
          <Panel title={tr('Related entries')}>
            <AuditRelatedLinks log={log} />
          </Panel>
        }
      />
    </div>
  );
};
