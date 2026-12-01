import React, { useState } from 'react';
import { tr } from '@/i18n';
import { OwnerName, PersonName } from '../../../components/Names';
import { usePersonNames } from '../../../hooks/usePersonNames';
import { Link } from 'react-router-dom';
import { adminSanctionsApi } from '@/api/adminSanctionsApi';
import type { SanctionDetailDto } from '@/types/adminSanctions';
import { AdminDrawer } from '../../../components/AdminDrawer';
import { AdminButton } from '../../../components/AdminButton';
import { ActionDialog } from '../../../components/ActionDialog';
import { Banner } from '../../../components/Banner';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { QueryState } from '../../../components/PageLayout';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { Timeline } from '../../../components/Timeline';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { formatDateTimeIct, formatVnd, orEmpty } from '../../../utils/format';
import { useLotOptions } from '../../../hooks/useLotOptions';
import { SYNC_TARGETS, TIMELINE_LABEL, hasSyncProblem, levelLabel, levelTone, scopeText } from './sanctionFormat';

const syncedAt = (detail: SanctionDetailDto, key: (typeof SYNC_TARGETS)[number]['key']) =>
  key === 'userServiceSyncStatus' ? detail.userServiceSyncedAtUtc : key === 'parkingSyncStatus' ? detail.parkingSyncedAtUtc : detail.notificationSentAtUtc;

const evidenceText = (json: string | null): string => {
  if (!json) return '—';
  try {
    const parsed: unknown = JSON.parse(json);
    if (parsed && typeof parsed === 'object' && 'note' in parsed && typeof (parsed as { note: unknown }).note === 'string')
      return (parsed as { note: string }).note;
    return JSON.stringify(parsed);
  } catch {
    return json;
  }
};

/** Body của drawer – tách riêng để test không cần portal của AdminDrawer. */
export const SanctionDetailBody: React.FC<{ detail: SanctionDetailDto; onChanged: (detail: SanctionDetailDto) => void }> = ({ detail, onChanged }) => {
  const toast = useAdminToast();
  const [retrying, setRetrying] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const s = detail.sanction;
  const { byId } = useLotOptions();
  const scope = scopeText(s, byId(s.parkingLotId ?? 0)?.name);
  const nameOf = usePersonNames(detail.timeline.map((t) => t.userId));
  const syncProblem = hasSyncProblem(s);

  const retry = async () => {
    setRetrying(true);
    try {
      const next = await adminSanctionsApi.retrySync(s.id);
      const stillFailing = hasSyncProblem(next.sanction);
      toast.show({
        type: stillFailing ? 'error' : 'success',
        title: stillFailing ? tr('Some services are still not updated') : tr('Sanction synced'),
        message: stillFailing ? tr('Check the service status below and try again later.') : undefined,
      });
      onChanged(next);
    } catch (err: unknown) {
      toast.show({ type: 'error', title: tr('Retry failed'), message: err instanceof Error ? err.message : String(err) });
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="adm-motion-fade flex flex-col gap-4">
      {s.status === 'Active' && syncProblem && (
        <Banner tone="warning">{tr('The sanction is saved but not every service has applied it yet. Retry the sync after the service is back.')}</Banner>
      )}
      <section className="flex flex-col border border-(--admin-border-default) p-3">
        <DetailList>
          <DetailRow label={tr('Level')}>
            <StatusIndicator label={levelLabel(s.level, s.parkingLotId)} tone={levelTone(s.level)} />
          </DetailRow>
          <DetailRow label={tr('Status')}>
            <StatusIndicator value={s.status} />
          </DetailRow>
          <DetailRow label={tr('Owner')}>
            <Link className="adm-type-link-default text-(--admin-brand-navy-900)" to={`/admin/support/sanctions?ownerProfileId=${s.ownerProfileId}`}>
              <OwnerName id={s.ownerProfileId} />
            </Link>
            {s.ownerUserId !== null && (
              <>
                {' · '}
                <Link className="adm-type-link-default text-(--admin-brand-navy-900)" to={`/admin/operations/users/${s.ownerUserId}`}>
                  <PersonName id={s.ownerUserId} />
                </Link>
              </>
            )}
          </DetailRow>
          <DetailRow label={tr('Scope')}>
            {s.parkingLotId === null ? (
              scope
            ) : (
              <Link className="adm-type-link-default text-(--admin-brand-navy-900)" to={`/admin/operations/parking-lots/${s.parkingLotId}`}>
                {scope}
              </Link>
            )}
          </DetailRow>
          <DetailRow label={tr('Reason')}>{s.reason}</DetailRow>
          <DetailRow label={tr('Evidence')}>{evidenceText(detail.evidenceJson)}</DetailRow>
          <DetailRow label={tr('Starts')}>{formatDateTimeIct(s.startsAtUtc)}</DetailRow>
          <DetailRow label={tr('Ends')}>{s.endsAtUtc ? formatDateTimeIct(s.endsAtUtc) : tr('No end (permanent)')}</DetailRow>
          {s.correctionDueAtUtc && <DetailRow label={tr('Correction due')}>{formatDateTimeIct(s.correctionDueAtUtc)}</DetailRow>}
          <DetailRow label={tr('Appeal until')}>{formatDateTimeIct(s.appealDeadlineUtc)}</DetailRow>
          <DetailRow label={tr('Penalty')}>{s.penaltyAmount === null ? '—' : formatVnd(s.penaltyAmount)}</DetailRow>
          <DetailRow label={tr('Issued by')}>
            <PersonName id={s.issuedByUserId} />
          </DetailRow>
          {s.revokedAtUtc && (
            <DetailRow label={tr('Revoked')}>
              {formatDateTimeIct(s.revokedAtUtc)} · <PersonName id={detail.revokedByUserId} /> · {orEmpty(detail.revokeReason)}
            </DetailRow>
          )}
          {detail.riskFlagIds.length > 0 && <DetailRow label={tr('Risk flags')}>{detail.riskFlagIds.length}</DetailRow>}
        </DetailList>
      </section>

      <section className="flex flex-col gap-2 border border-(--admin-border-default) p-3" aria-label={tr('Service sync')}>
        <div className="flex items-center justify-between gap-2">
          <h3 className="adm-type-panel-title m-0 uppercase text-(--admin-text-secondary)">{tr('Service sync')}</h3>
          <AdminButton icon="refresh" onClick={retry} disabled={!syncProblem || retrying} loading={retrying} loadingLabel={tr('Retrying…')}>
            {tr('Retry sync')}
          </AdminButton>
        </div>
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {SYNC_TARGETS.map((t) => (
            <li key={t.key} data-testid={`sync-${t.key}`} className="flex items-center justify-between gap-3">
              <span className="adm-type-body-default">{t.label}</span>
              <span className="flex items-center gap-2">
                <StatusIndicator value={s[t.key]} />
                <span className="adm-type-body-small text-(--admin-text-secondary)">{formatDateTimeIct(syncedAt(detail, t.key))}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2 border border-(--admin-border-default) p-3">
        <h3 className="adm-type-panel-title m-0 uppercase text-(--admin-text-secondary)">{tr('Timeline')}</h3>
        {detail.timeline.length === 0 ? (
          <span className="adm-type-body-small text-(--admin-text-secondary)">{tr('No audit entries.')}</span>
        ) : (
          <Timeline
            entries={detail.timeline.map((t, i) => ({
              key: String(t.auditLogId),
              title: TIMELINE_LABEL[t.action] ?? t.action,
              meta: `${formatDateTimeIct(t.atUtc)} · ${t.userId === null ? tr('System') : nameOf(t.userId)}${t.reason ? ` · ${t.reason}` : ''}`,
              state: t.action.endsWith('Revoked') || t.action.endsWith('Locked') ? 'danger' : i === detail.timeline.length - 1 ? 'current' : 'done',
            }))}
          />
        )}
        <Link className="adm-type-link-small text-(--admin-brand-navy-900)" to={`/admin/access/audit-log?entityId=${s.id}`}>
          {tr('Open in Audit Log')}
        </Link>
      </section>

      {s.status === 'Active' && (
        <div className="flex justify-end">
          <AdminButton variant="destructive" onClick={() => setRevokeOpen(true)}>
            {tr('Revoke sanction')}
          </AdminButton>
        </div>
      )}

      <ActionDialog
        open={revokeOpen}
        title={tr('Revoke sanction')}
        description={
          s.parkingLotId === null && (s.level === 'TemporarySuspension' || s.level === 'PermanentBan')
            ? tr('Unlocks the owner account (Users › Unlock owner flow) and notifies the owner.')
            : tr('Lifts the sanction on the lot and notifies the owner.')
        }
        confirmLabel={tr('Revoke sanction')}
        destructive
        field={{ label: tr('Reason'), required: true, requiredMessage: tr('A reason is required.'), maxLength: 1000, placeholder: tr('Why is it revoked (appeal accepted, issued by mistake…)?') }}
        onClose={() => setRevokeOpen(false)}
        onSubmit={async (reason) => {
          const next = await adminSanctionsApi.revoke(s.id, { reason: reason.trim() });
          toast.show({ type: 'success', title: tr('Sanction revoked') });
          setRevokeOpen(false);
          onChanged(next);
        }}
      />
    </div>
  );
};

/** Slide-over chi tiết chế tài (?sanction= trên URL nên F5 / Back vẫn giữ). */
export const SanctionDetailDrawer: React.FC<{ id: number; onClose: () => void; onChanged: () => void }> = ({ id, onClose, onChanged }) => {
  const query = useAdminQuery(() => adminSanctionsApi.getById(id), [id]);
  const [override, setOverride] = useState<SanctionDetailDto | null>(null);
  const detail = override ?? query.data;
  const { byId } = useLotOptions();
  return (
    <AdminDrawer
      open
      width={560}
      title={tr('Sanction')}
      description={detail ? `${levelLabel(detail.sanction.level, detail.sanction.parkingLotId)} · ${scopeText(detail.sanction, byId(detail.sanction.parkingLotId ?? 0)?.name)}` : undefined}
      onClose={onClose}
    >
      {!detail ? (
        <QueryState
          status={query.status}
          error={query.error}
          onRetry={query.refetch}
          copy={{ emptyTitle: tr('Sanction not found'), emptyMessage: tr('Check the link.'), errorTitle: tr('Could not load the sanction'), service: 'AdminService' }}
        />
      ) : (
        <SanctionDetailBody
          detail={detail}
          onChanged={(next) => {
            setOverride(next);
            onChanged();
          }}
        />
      )}
    </AdminDrawer>
  );
};
