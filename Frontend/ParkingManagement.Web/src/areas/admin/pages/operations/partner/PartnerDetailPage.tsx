import React, { useState } from 'react';
import { tr } from '@/i18n';
import { PersonName } from '../../../components/Names';
import { usePersonNames } from '../../../hooks/usePersonNames';
import { useParams } from 'react-router-dom';
import { adminLotContractsApi } from '@/api/adminLotContractsApi';
import { adminPartnerOnboardingApi } from '@/api/adminPartnerOnboardingApi';
import { PartnerApplicationStatus as S } from '@/types/adminEnums';
import type { LotContractSummaryDto } from '@/types/adminLotContracts';
import type { PartnerApplicationDetailDto } from '@/types/adminPartnerOnboarding';
import { AdminTitleBar } from '../../../layout/AdminTitleBar';
import { AdminButton } from '../../../components/AdminButton';
import { Banner } from '../../../components/Banner';
import { CellLink, CellStatus, CellText, CellTwoLine, DataTable, type DataTableColumn } from '../../../components/DataTable';
import { DetailColumns, QueryState, SummaryRow } from '../../../components/PageLayout';
import { Panel } from '../../../components/Panel';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { Timeline, type TimelineEntry } from '../../../components/Timeline';
import { ActionDialog } from '../../../components/ActionDialog';
import { DialogSummary } from '../../../components/AdminDialog';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminBreadcrumb } from '../../../hooks/useAdminBreadcrumb';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatDate, formatDateTimeIct, formatNumber, orEmpty } from '../../../utils/format';
import { KYB_BASE } from '../kyb/kybFormat';
import { bankText, percentText } from '../lot-contracts/lotContractFormat';
import { IssueAccountDialog } from './PartnerAccountDialog';
import { PartnerDocumentsPanel } from './PartnerDocumentsPanel';
import { PartnerEditLinkDialog } from './PartnerEditLinkDialog';
import { DiscardApplicationDialog } from './DiscardApplicationDialog';
import { RequestInfoDialog } from './RequestInfoDialog';
import { AuditTrailLink } from '../../../components/AuditTrailLink';
import { auditLogListLink } from '../../access/auditLogFormat';

type Dialog = 'startReview' | 'requestInfo' | 'reject' | 'cancel' | 'resend' | 'resendInfo' | 'createAccount' | 'editLink' | null;

const FLOW: Array<{ status: string; title: string }> = [
  { status: S.Submitted, title: tr('Submitted') },
  { status: S.UnderReview, title: tr('Under review') },
  { status: S.AccountIssued, title: tr('Account issued') },
  { status: S.Activated, title: tr('Activated') },
];

/** Mục timeline cho vòng yêu cầu bổ sung (T3 / T4): chỉ hiện khi đã có. */
const infoEntries = (app: PartnerApplicationDetailDto): TimelineEntry[] => [
  ...(app.infoRequestedAtUtc
    ? [
        {
          key: 'info-requested',
          title: tr('More info requested'),
          meta: `${formatDate(app.infoRequestedAtUtc)}${app.infoRequestDueAtUtc ? tr(' · respond by {0}', formatDate(app.infoRequestDueAtUtc)) : ''}`,
          state: 'done' as const,
        },
      ]
    : []),
  ...(app.infoProvidedAtUtc
    ? [{ key: 'info-provided', title: tr('Info provided'), meta: formatDate(app.infoProvidedAtUtc), state: 'done' as const }]
    : []),
];

const timeline = (app: PartnerApplicationDetailDto): TimelineEntry[] => {
  if (app.status === S.Rejected || app.status === S.Cancelled) {
    const cancelled = app.status === S.Cancelled;
    return [
      { key: 'submitted', title: tr('Submitted'), meta: formatDate(app.createdAtUtc), state: 'done' },
      ...infoEntries(app),
      {
        key: 'end',
        title: cancelled ? tr('Discarded') : tr('Rejected'),
        meta: `${formatDate(cancelled ? app.cancelledAtUtc ?? app.updatedAtUtc : app.updatedAtUtc)} · ${orEmpty(cancelled ? app.cancelReason : app.rejectReason)}`,
        state: 'danger',
      },
    ];
  }
  const effective = app.status === S.NeedsMoreInfo ? S.UnderReview : app.status;
  const current = FLOW.findIndex((f) => f.status === effective);
  const flow: TimelineEntry[] = FLOW.map((f, i) => ({
    key: f.status,
    title: app.status === S.NeedsMoreInfo && i === current ? tr('Needs more info') : f.title,
    meta: i === 0 ? formatDate(app.createdAtUtc) : i === current ? formatDate(app.updatedAtUtc) : undefined,
    state: i < current || (i === current && app.status === S.Activated) ? 'done' : i === current ? 'current' : 'upcoming',
  }));
  // Các mục yêu cầu bổ sung chèn ngay sau "Submitted".
  return [flow[0], ...infoEntries(app), ...flow.slice(1)];
};

const lotColumns: DataTableColumn<LotContractSummaryDto>[] = [
  { key: 'number', header: tr('Contract'), width: 150, render: (c) => <CellLink to={`${KYB_BASE}/${c.kybApplicationId}`}>{c.contractNumber}</CellLink> },
  { key: 'lot', header: tr('Lot'), render: (c) => <CellTwoLine primary={c.lotName} secondary={c.lotCity} /> },
  { key: 'fee', header: tr('Fee'), width: 80, render: (c) => <CellText>{percentText(c.commissionRate)}</CellText> },
  { key: 'status', header: tr('Status'), width: 110, render: (c) => <CellStatus value={c.status} /> },
];

/** Hợp đồng của các bãi thuộc chủ bãi này (mỗi bãi một hợp đồng, lập từ KYB Review). */
const OwnerLotContracts: React.FC<{ ownerProfileId: number }> = ({ ownerProfileId }) => {
  const query = useAdminQuery(() => adminLotContractsApi.list({ ownerProfileId, page: 1, pageSize: 50 }), [ownerProfileId], (d) => d.items.length === 0);
  return (
    <Panel title={tr('Lot contracts')} description={tr('One contract per lot, negotiated and signed in the lot’s KYB review')} padded={false}>
      <DataTable
        bare
        columns={lotColumns}
        rows={query.status === 'ready' ? query.data?.items ?? [] : []}
        rowKey={(c) => c.id}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{
              emptyTitle: tr('No lot contracts yet'),
              emptyMessage: tr('The owner creates lots and submits KYB; contracts are created in KYB Review.'),
              errorTitle: tr('Could not load lot contracts'),
              service: 'AdminService',
            }}
          />
        }
      />
    </Panel>
  );
};

/** Operations / Partner Onboarding / Detail (US-116): thẩm định hồ sơ + cấp tài khoản; hợp đồng ký theo từng bãi. */
export const PartnerDetailPage: React.FC = () => {
  const { id } = useParams();
  const appId = Number(id);
  const valid = Number.isInteger(appId) && appId > 0;
  const toast = useAdminToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const query = useAdminQuery(valid ? () => adminPartnerOnboardingApi.getById(appId) : null, [appId]);
  const app = query.data;
  const nameOf = usePersonNames([app?.reviewerAdminId]);

  useAdminBreadcrumb(app ? app.code : null);

  if (!app) {
    return (
      <>
        <AdminTitleBar title={tr('Partner Onboarding')} />
        <QueryState
          status={valid ? query.status : 'empty'}
          error={query.error}
          onRetry={query.refetch}
          bare={false}
          copy={{ emptyTitle: tr('Application not found'), emptyMessage: tr('Check the link or go back to the list.'), errorTitle: tr('Could not load the application'), service: 'AdminService' }}
        />
      </>
    );
  }

  const done = (title: string) => {
    toast.show({ type: 'success', title, message: `${app.code} · ${app.businessName}` });
    query.refetch();
  };
  const close = () => setDialog(null);
  const retryCleanup = async () => {
    try {
      await adminPartnerOnboardingApi.retryCleanup(app.id);
      done(tr('Owner account removed'));
    } catch (err: unknown) {
      toast.show({ type: 'error', title: tr('Cleanup failed'), message: err instanceof Error ? err.message : String(err) });
    }
  };
  const summary = <DialogSummary title={`${app.code} · ${app.businessName}`} subtitle={tr('MST {0} · {1} · {2}', app.taxCode, app.fullName, app.email)} />;
  const can = (status: string) => app.nextStatuses.includes(status);

  const actions =
    app.status === S.Submitted ? (
      <AdminButton onClick={() => setDialog('startReview')}>{tr('Start review')}</AdminButton>
    ) : app.status === S.UnderReview ? (
      <>
        <AdminButton variant="onNavy" onClick={() => setDialog('requestInfo')}>
          {tr('Request info')}
        </AdminButton>
        <AdminButton onClick={() => setDialog('createAccount')}>{tr('Create owner account')}</AdminButton>
      </>
    ) : app.status === S.NeedsMoreInfo ? (
      <>
        <AdminButton variant="onNavy" onClick={() => setDialog('editLink')}>
          {tr('Link for applicant')}
        </AdminButton>
        <AdminButton onClick={() => setDialog('resendInfo')}>{tr('Resend request email')}</AdminButton>
      </>
    ) : app.status === S.AccountIssued ? (
      <AdminButton onClick={() => setDialog('resend')}>{tr('Resend activation')}</AdminButton>
    ) : undefined;

  return (
    <>
      <AdminTitleBar
        title={app.businessName}
        subtitle={tr('{0} · submitted {1} · reviewer {2}', app.code, formatDate(app.createdAtUtc), nameOf(app.reviewerAdminId))}
        actions={
          <>
            <AuditTrailLink to={auditLogListLink({ entity: 'PartnerApplication', entityId: String(app.id) })} />
            {actions}
          </>
        }
      />
      {app.status === S.NeedsMoreInfo && (
        <Banner tone="warning">
          {tr('More info requested:')}{' '}{orEmpty(app.infoRequestNote)}{' '}{tr('· waiting for the applicant')}
          {app.infoRequestDueAtUtc ? tr(' (respond by {0} ICT)', formatDateTimeIct(app.infoRequestDueAtUtc)) : ''}{tr('. Their update moves the application back to Under review.')}
        </Banner>
      )}
      {app.status === S.NeedsMoreInfo && app.infoRequestEmailStatus === 'Failed' && (
        <Banner tone="danger">
          {tr('The request email could not be queued:')}{' '}{orEmpty(app.infoRequestEmailError)}{tr('. Use “Resend request email”, or copy “Link for applicant”.')}
        </Banner>
      )}
      {app.status === S.UnderReview && app.infoProvidedAtUtc && app.infoRequestedAtUtc && (
        <Banner tone="info">{tr('The applicant provided the requested information on')}{' '}{formatDateTimeIct(app.infoProvidedAtUtc)}{' '}{tr('ICT · Updated.')}</Banner>
      )}
      {app.status === S.Rejected && <Banner tone="danger">{tr('Rejected:')}{' '}{orEmpty(app.rejectReason)}</Banner>}
      {app.status === S.Cancelled && <Banner tone="danger">{tr('Discarded:')}{' '}{orEmpty(app.cancelReason)}</Banner>}
      {app.status === S.Cancelled && app.cleanupSyncStatus === 'Failed' && (
        <Banner tone="danger">
          {tr('The application is discarded, but the owner account has not been removed yet:')}{' '}{orEmpty(app.cleanupError)}.{' '}
          <AdminButton variant="secondary" onClick={() => void retryCleanup()}>
            {tr('Retry cleanup')}
          </AdminButton>
        </Banner>
      )}
      {app.status === S.AccountIssued && (
        <Banner tone="info">{tr('Owner account issued · waiting for the owner to activate.')}</Banner>
      )}
      <SummaryRow
        items={[
          { label: tr('Status'), value: <StatusIndicator value={app.status} /> },
          { label: tr('Owner account'), value: <span className="adm-type-body-strong">{app.createdOwnerProfileId ? tr('Issued') : '—'}</span> },
        ]}
        actions={
          (can(S.Cancelled) || can(S.Rejected)) && (
            <>
              {can(S.Cancelled) && (
                <AdminButton variant="destructive" onClick={() => setDialog('cancel')}>
                  {tr('Discard application')}
                </AdminButton>
              )}
              {can(S.Rejected) && (
                <AdminButton variant="secondary" onClick={() => setDialog('reject')}>
                  {tr('Reject')}
                </AdminButton>
              )}
            </>
          )
        }
      />
      <DetailColumns
        main={
          <>
            <Panel title={tr('Applicant')}>
              <DetailList>
                <DetailRow label={tr('Full name')}>{app.fullName}</DetailRow>
                <DetailRow label={tr('Position')}>{orEmpty(app.position)}</DetailRow>
                <DetailRow label={tr('Email')}>{app.email}</DetailRow>
                <DetailRow label={tr('Phone')}>{app.phone}</DetailRow>
                <DetailRow label={tr('Consent accepted')}>{formatDateTimeIct(app.consentAcceptedAtUtc)}</DetailRow>
              </DetailList>
            </Panel>
            <Panel title={tr('Business')}>
              <DetailList>
                <DetailRow label={tr('Business type')}>{humanizeEnum(app.businessType)}</DetailRow>
                <DetailRow label={tr('Business name')}>{app.businessName}</DetailRow>
                <DetailRow label={tr('Tax code')}>{app.taxCode}</DetailRow>
                <DetailRow label={tr('Business address')}>{app.businessAddress}</DetailRow>
                <DetailRow label={tr('Legal representative')}>
                  {app.legalRepresentativeName}
                  {app.legalRepresentativePosition ? ` · ${app.legalRepresentativePosition}` : ''}
                </DetailRow>
                <DetailRow label={tr('Representative ID number')}>{orEmpty(app.legalRepresentativeIdNumber)}</DetailRow>
                <DetailRow label={tr('Representative date of birth')}>{formatDate(app.legalRepresentativeDateOfBirth)}</DetailRow>
                <DetailRow label={tr('Gender')}>{orEmpty(app.legalRepresentativeGender)}</DetailRow>
                <DetailRow label={tr('Permanent residence')}>{orEmpty(app.legalRepresentativeAddress)}</DetailRow>
                <DetailRow label={tr('ID card issued')}>
                  {app.legalRepresentativeIdIssueDate
                    ? `${formatDate(app.legalRepresentativeIdIssueDate)} · ${app.legalRepresentativeIdIssuePlace ?? '—'}`
                    : '—'}
                </DetailRow>
                <DetailRow label={tr('ID card valid until')}>
                  {app.legalRepresentativeIdExpiryDate
                    ? formatDate(app.legalRepresentativeIdExpiryDate)
                    : app.legalRepresentativeIdIssueDate
                      ? tr('No expiry')
                      : '—'}
                </DetailRow>
                <DetailRow label={tr('Business licence')}>
                  {app.businessLicenseUrl ? (
                    <a href={app.businessLicenseUrl} target="_blank" rel="noreferrer" className="adm-type-link-default text-(--admin-brand-navy-900) hover:underline">
                      {tr('Open ↗')}
                    </a>
                  ) : (
                    '—'
                  )}
                </DetailRow>
              </DetailList>
            </Panel>
            <PartnerDocumentsPanel applicationId={app.id} />
            <Panel title={tr('Lots declared')}>
              <DetailList>
                <DetailRow label={tr('Lot count')}>{app.lotCount}</DetailRow>
                <DetailRow label={tr('Primary lot address')}>{app.primaryLotAddress}</DetailRow>
                <DetailRow label={tr('Estimated car slots')}>{formatNumber(app.estimatedCarSlots)}</DetailRow>
                <DetailRow label={tr('Estimated motorbike slots')}>{formatNumber(app.estimatedMotorbikeSlots)}</DetailRow>
                <DetailRow label={tr('Operating hours')}>{orEmpty(app.operatingHours)}</DetailRow>
              </DetailList>
            </Panel>
            {app.createdOwnerProfileId !== null && <OwnerLotContracts ownerProfileId={app.createdOwnerProfileId} />}
          </>
        }
        side={
          <>
            <Panel title={tr('Status timeline')} description={tr('Every status change on this application')}>
              <Timeline entries={timeline(app)} />
            </Panel>
            <Panel title={tr('Allowed next steps')}>
              <p className="adm-type-body-default m-0 text-(--admin-text-primary)">
                {app.nextStatuses.length > 0 ? app.nextStatuses.map((s) => humanizeEnum(s)).join(' · ') : tr('None — terminal')}
              </p>
            </Panel>
            <Panel
              title={tr('Payout account')}
              description={app.payoutBank && app.createdOwnerProfileId === null ? tr('Provided by the applicant · not verified') : tr('Printed in Appendix 02 of every lot contract')}
            >
              <p className="adm-type-body-default m-0 text-(--admin-text-primary)">{app.payoutBank ? bankText(app.payoutBank) : tr('Set when the owner account is issued.')}</p>
            </Panel>
            {app.createdOwnerProfileId !== null && (
              <Panel title={tr('Owner account')} description={tr('Created when the account is issued')}>
                <DetailList>
                  <DetailRow label={tr('User')}>
                    <PersonName id={app.createdUserId} />
                  </DetailRow>
                </DetailList>
              </Panel>
            )}
          </>
        }
      />

      <ActionDialog
        open={dialog === 'startReview'}
        title={tr('Start review')}
        description={tr('The application moves to Under review and you become the reviewer.')}
        confirmLabel={tr('Start review')}
        onClose={close}
        onSubmit={async () => {
          await adminPartnerOnboardingApi.startReview(app.id);
          done(tr('Review started'));
        }}
      >
        {summary}
      </ActionDialog>
      <RequestInfoDialog open={dialog === 'requestInfo'} app={app} onClose={close} onDone={() => done(tr('Info requested'))} />
      <ActionDialog
        open={dialog === 'resendInfo'}
        title={tr('Resend request email')}
        description={tr('A new link is emailed to {0}; the previous link stops working.', app.email)}
        confirmLabel={tr('Resend email')}
        onClose={close}
        onSubmit={async () => {
          await adminPartnerOnboardingApi.resendInfoRequest(app.id, { rowVersion: app.rowVersion ?? null });
          done(tr('Request email resent'));
        }}
      >
        {summary}
      </ActionDialog>
      <ActionDialog
        open={dialog === 'reject'}
        title={tr('Reject application')}
        description={tr('Terminal. No owner account is created.')}
        confirmLabel={tr('Reject application')}
        destructive
        field={{ label: tr('Reason'), required: true, requiredMessage: tr('A reason is required.'), placeholder: tr('Why is this application rejected?'), maxLength: 1000 }}
        onClose={close}
        onSubmit={async (reason) => {
          await adminPartnerOnboardingApi.reject(app.id, { reason });
          done(tr('Application rejected'));
        }}
      >
        {summary}
      </ActionDialog>
      <DiscardApplicationDialog open={dialog === 'cancel'} app={app} onClose={close} onDone={() => done(tr('Application discarded'))} />
      <ActionDialog
        open={dialog === 'resend'}
        title={tr('Resend activation link')}
        description={tr('The current link stops working and a new one is emailed to {0}.', app.email)}
        confirmLabel={tr('Resend link')}
        onClose={close}
        onSubmit={async () => {
          await adminPartnerOnboardingApi.resendActivation(app.id);
          done(tr('Activation resent'));
        }}
      >
        {summary}
      </ActionDialog>
      {dialog === 'createAccount' && <IssueAccountDialog app={app} onClose={close} onDone={done} />}
      {dialog === 'editLink' && <PartnerEditLinkDialog app={app} onClose={close} />}
    </>
  );
};
