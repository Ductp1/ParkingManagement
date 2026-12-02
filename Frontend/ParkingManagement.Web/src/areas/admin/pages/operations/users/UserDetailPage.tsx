import React, { useState } from 'react';
import { tr } from '@/i18n';
import { PersonName } from '../../../components/Names';
import { useNavigate, useParams } from 'react-router-dom';
import { adminUsersApi } from '@/api/adminUsersApi';
import { adminOperationsApi } from '@/api/adminOperationsApi';
import { SanctionStatus, SanctionSyncStatus, UserRoleType, UserStatus } from '@/types/adminEnums';
import type { AdminUserDto, SanctionDto } from '@/types/adminUsers';
import type { PagedResult } from '@/types/adminCommon';
import { AdminTitleBar } from '../../../layout/AdminTitleBar';
import { AdminButton } from '../../../components/AdminButton';
import { Banner } from '../../../components/Banner';
import { DetailColumns, QueryState } from '../../../components/PageLayout';
import { Panel } from '../../../components/Panel';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { StateBlock } from '../../../components/StateBlock';
import { CellAmount, CellLink, CellMono, CellMuted, CellStatus, CellText, DataTable } from '../../../components/DataTable';
import { useAdminQuery, type AdminQueryResult } from '../../../hooks/useAdminQuery';
import { useAdminBreadcrumb } from '../../../hooks/useAdminBreadcrumb';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatDateTime, formatShortDateTime, formatVnd, orEmpty } from '../../../utils/format';
import { DeleteUserDialog, LockOwnerDialog, ReactivateUserDialog, SuspendUserDialog, UnlockOwnerDialog } from './UserDialogs';
import { MoreActionsMenu } from '../../../components/MoreActionsMenu';
import { useAppSelector } from '@/store';
import { AuditTrailLink } from '../../../components/AuditTrailLink';
import { auditLogListLink } from '../../access/auditLogFormat';
import { UserDataRequestsPanel } from './UserDataRequestsPanel';

type UserDialog = 'lock' | 'unlock' | 'suspend' | 'reactivate' | 'delete' | null;

const queryCopy = (title: string, service: string) => ({ emptyTitle: tr('Nothing here yet'), emptyMessage: tr('No records.'), errorTitle: title, service });

/** Panel con tự gọi API riêng và hiển thị trạng thái gọn trong panel. */
const PanelQuery = <T,>({ query, service, title, children }: { query: AdminQueryResult<T>; service: string; title: string; children: (data: T) => React.ReactNode }) =>
  query.status === 'ready' && query.data !== null ? (
    <>{children(query.data)}</>
  ) : (
    <QueryState status={query.status} error={query.error} onRetry={query.refetch} copy={queryCopy(title, service)} />
  );

const OwnerSections: React.FC<{ user: AdminUserDto; sanctions: AdminQueryResult<PagedResult<SanctionDto>> }> = ({ user, sanctions }) => {
  const ownerProfileId = user.ownerProfile!.id;
  const lots = useAdminQuery(() => adminOperationsApi.getOwnerParkingLots(ownerProfileId), [ownerProfileId], (d) => d.length === 0);

  return (
    <>
      <Panel title={tr('Owner profile')}>
        <DetailList>
          <DetailRow label={tr('Business name')}>{user.ownerProfile!.businessName}</DetailRow>
        </DetailList>
      </Panel>
      <Panel title={tr('Lots')} padded={false}>
        <PanelQuery query={lots} service="ParkingService" title={tr('Could not load lots')}>
          {(data) => (
            <DataTable
              bare
              rows={data}
              rowKey={(r) => r.id}
              columns={[
                { key: 'lot', header: tr('Lot'), render: (r) => <CellLink to={`/admin/operations/parking-lots/${r.id}`}>{r.name}</CellLink> },
                { key: 'city', header: tr('City'), render: (r) => <CellText>{r.city}</CellText> },
                { key: 'slots', header: tr('Slots'), render: (r) => <CellText>{r.totalSlots}</CellText> },
                { key: 'status', header: tr('Status'), render: (r) => <CellStatus value={r.status} /> },
              ]}
            />
          )}
        </PanelQuery>
      </Panel>
      <Panel
        title={tr('Sanction history')}
        description={tr('Owner- and lot-level')}
        padded={false}
        action={{ label: tr('Open in Sanctions →'), to: `/admin/support/sanctions?ownerProfileId=${ownerProfileId}` }}
      >
        <PanelQuery query={sanctions} service="AdminService" title={tr('Could not load sanctions')}>
          {(data) => (
            <DataTable
              bare
              rows={data.items}
              rowKey={(r) => r.id}
              placeholder={<StateBlock type="empty" bare title={tr('No sanctions')} message={tr('Issued sanctions appear here.')} />}
              columns={[
                { key: 'id', header: '#', width: 50, render: (r) => <CellMono>{r.id}</CellMono> },
                { key: 'level', header: tr('Level'), render: (r) => <CellText>{humanizeEnum(r.level)}</CellText> },
                { key: 'scope', header: tr('Scope'), render: (r) => <CellText>{r.parkingLotId ? tr('Lot {0}', r.parkingLotId) : tr('Owner')}</CellText> },
                { key: 'reason', header: tr('Reason'), render: (r) => <CellText>{r.reason}</CellText> },
                {
                  key: 'period',
                  header: tr('Period'),
                  render: (r) => (
                    <CellMuted>
                      {formatDateTime(r.startsAtUtc)} → {r.endsAtUtc ? formatDateTime(r.endsAtUtc) : '—'}
                    </CellMuted>
                  ),
                },
                { key: 'status', header: tr('Status'), render: (r) => <CellStatus value={r.status} /> },
                { key: 'sync', header: tr('Account update'), render: (r) => <CellStatus value={r.userServiceSyncStatus} /> },
              ]}
            />
          )}
        </PanelQuery>
      </Panel>
    </>
  );
};

const DriverSections: React.FC<{ userId: number }> = ({ userId }) => {
  const vehicles = useAdminQuery(() => adminOperationsApi.getUserVehicles(userId), [userId], (d) => d.length === 0);
  const bookings = useAdminQuery(() => adminOperationsApi.getUserBookings(userId), [userId], (d) => d.length === 0);
  return (
    <>
      <Panel title={tr('Vehicles')} padded={false}>
        <PanelQuery query={vehicles} service="VehicleService" title={tr('Could not load vehicles')}>
          {(data) => (
            <DataTable
              bare
              rows={data}
              rowKey={(r) => r.id}
              columns={[
                { key: 'plate', header: tr('Plate'), render: (r) => <CellMono>{r.plateDisplay || r.plateNumber}</CellMono> },
                { key: 'type', header: tr('Type'), render: (r) => <CellText>{humanizeEnum(r.vehicleType)}</CellText> },
                { key: 'fuel', header: tr('Fuel'), render: (r) => <CellText>{humanizeEnum(r.fuelType)}</CellText> },
                { key: 'model', header: tr('Brand / model'), render: (r) => <CellText>{[r.brand, r.model].filter(Boolean).join(' ') || '—'}</CellText> },
                { key: 'color', header: tr('Color'), render: (r) => <CellText>{orEmpty(r.color)}</CellText> },
                { key: 'height', header: tr('Height'), render: (r) => <CellText>{r.heightCm}{' '}{tr('cm')}</CellText> },
                { key: 'default', header: tr('Default'), render: (r) => <CellText>{r.isDefault ? tr('Yes') : tr('No')}</CellText> },
              ]}
            />
          )}
        </PanelQuery>
      </Panel>
      <Panel title={tr('Recent bookings')} padded={false}>
        <PanelQuery query={bookings} service="BookingService" title={tr('Could not load bookings')}>
          {(data) => (
            <DataTable
              bare
              rows={data.slice(0, 5)}
              rowKey={(r) => r.id}
              columns={[
                { key: 'code', header: tr('Booking'), render: (r) => <CellLink to={`/admin/operations/bookings/${r.code}`}>{r.code}</CellLink> },
                { key: 'lot', header: tr('Lot'), render: (r) => <CellText>{r.parkingLotName}</CellText> },
                { key: 'start', header: tr('Start'), render: (r) => <CellMuted>{formatShortDateTime(r.startAtUtc)}</CellMuted> },
                { key: 'status', header: tr('Status'), render: (r) => <CellStatus value={r.status} /> },
                { key: 'total', header: tr('Total'), render: (r) => <CellAmount>{formatVnd(r.totalAmount)}</CellAmount> },
              ]}
            />
          )}
        </PanelQuery>
      </Panel>
    </>
  );
};

/** Operations / Users / Detail – Driver / Owner / Owner locked / sync failed / Staff (US-096). */
export const UserDetailPage: React.FC = () => {
  const { id } = useParams();
  const userId = Number(id);
  const valid = Number.isInteger(userId) && userId > 0;
  const toast = useAdminToast();
  const navigate = useNavigate();
  const currentAdminId = useAppSelector((s) => s.auth.user?.id);
  const [loadedAt] = useState(() => Date.now());   // mốc so sánh "đang đình chỉ" (render phải thuần)
  const [dialog, setDialog] = useState<UserDialog>(null);

  const query = useAdminQuery(valid ? () => adminUsersApi.getById(userId) : null, [userId]);
  const user = query.data;
  const ownerProfileId = user?.ownerProfile?.id ?? null;
  const sanctions = useAdminQuery(
    ownerProfileId ? () => adminUsersApi.listOwnerSanctions(ownerProfileId, 1, 20) : null,
    [ownerProfileId],
    (d) => d.items.length === 0
  );

  useAdminBreadcrumb(user ? user.fullName : null);

  if (!user) {
    return (
      <>
        <AdminTitleBar title={tr('Users')} />
        <QueryState
          status={valid ? query.status : 'empty'}
          error={query.error}
          onRetry={query.refetch}
          bare={false}
          copy={{ emptyTitle: tr('User not found'), emptyMessage: tr('Check the link or go back to the Users list.'), errorTitle: tr('Could not load the user'), service: 'UserService' }}
        />
      </>
    );
  }

  const isOwner = user.roles.includes(UserRoleType.LotOwner) && user.ownerProfile !== null;
  const isDriver = user.roles.includes(UserRoleType.Driver);
  // Chủ bãi: khóa nằm ở OwnerProfile (Lock owner, US-096), User.Status giữ nguyên. Người dùng khác: Locked (vô thời hạn) hoặc Active + lockedUntilUtc.
  const isLocked = isOwner ? user.ownerLocked ?? user.status === UserStatus.Locked : user.status === UserStatus.Locked;
  const suspendedUntil = !isOwner && user.lockedUntilUtc && new Date(user.lockedUntilUtc).getTime() > loadedAt ? user.lockedUntilUtc : null;
  const suspended = !isOwner && (user.status === UserStatus.Locked || suspendedUntil !== null);
  const isSelf = currentAdminId === user.id;
  const canManage = !isSelf && user.status !== UserStatus.PendingVerification && user.status !== UserStatus.Banned;
  const latest = sanctions.data?.items[0] ?? null;
  const activeLock = sanctions.data?.items.find((s) => s.status === SanctionStatus.Active && s.parkingLotId === null) ?? null;
  const syncFailed = latest !== null && latest.userServiceSyncStatus === SanctionSyncStatus.Failed;

  const subtitle = [
    user.roles.map(humanizeEnum).join(', '),
    user.ownerProfile ? user.ownerProfile.businessName : null,
    isLocked ? tr('Locked') : null,
    suspended ? (suspendedUntil ? tr('Suspended until {0} ICT', formatDateTime(suspendedUntil)) : tr('Suspended')) : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const titleAction = isOwner ? (
    isLocked ? (
      <AdminButton onClick={() => setDialog('unlock')}>{tr('Unlock owner')}</AdminButton>
    ) : (
      <AdminButton variant="destructive" onClick={() => setDialog('lock')}>
        {tr('Lock owner')}
      </AdminButton>
    )
  ) : suspended ? (
    <AdminButton onClick={() => setDialog('reactivate')}>{tr('Reactivate')}</AdminButton>
  ) : canManage ? (
    <AdminButton variant="destructive" onClick={() => setDialog('suspend')}>
      {tr('Suspend')}
    </AdminButton>
  ) : undefined;
  const moreActions = isSelf ? [] : [{ key: 'delete', label: tr('Delete user…'), destructive: true, onSelect: () => setDialog('delete') }];

  const done = (title: string, message: string) => {
    toast.show({ type: 'success', title, message });
    query.refetch();
    sanctions.refetch();
  };

  return (
    <>
      <AdminTitleBar
        title={user.fullName}
        subtitle={subtitle}
        actions={
          <>
            <AuditTrailLink to={user.ownerProfile ? auditLogListLink({ ownerProfileId: user.ownerProfile.id }) : auditLogListLink({ userId: user.id })} />
            {titleAction}
            <MoreActionsMenu items={moreActions} />
          </>
        }
      />

      {suspended && (
        <Banner tone="danger">
          {tr('Suspended')}{' '}{suspendedUntil ? tr('until {0} ICT', formatDateTime(suspendedUntil)) : tr('indefinitely')} · “{orEmpty(user.lockReason)}{tr('”. The user is signed out and cannot sign in.')}
        </Banner>
      )}

      {isOwner && isLocked && latest && !syncFailed && (
        <Banner tone="danger">
          {tr('Owner locked')}{' '}{formatDateTime(latest.startsAtUtc)}{' '}{tr('ICT by')}{' '}<PersonName id={latest.issuedByUserId} /> · {humanizeEnum(latest.level)} · “{latest.reason}”.
        </Banner>
      )}
      {isOwner && syncFailed && latest && (
        <Banner tone="danger">
          {tr('The sanction was saved, but the account has not been updated yet. Ask the technical team to apply it.')}
        </Banner>
      )}

      <DetailColumns
        main={
          <>
            <Panel title={tr('Account')}>
              <DetailList>
                <DetailRow label={tr('User ID')}>{user.id}</DetailRow>
                <DetailRow label={tr('Email')}>{orEmpty(user.email)}</DetailRow>
                <DetailRow label={tr('Phone')}>{orEmpty(user.phoneNumber)}</DetailRow>
                <DetailRow label={tr('Status')}>
                  <StatusIndicator value={user.status} />
                </DetailRow>
              </DetailList>
            </Panel>
            <Panel title={tr('KYC')} description={tr('The document number is stored encrypted')}>
              <DetailList>
                <DetailRow label={tr('KYC status')}>
                  <StatusIndicator value={user.kycStatus} />
                </DetailRow>
              </DetailList>
            </Panel>
            {isOwner && <OwnerSections user={user} sanctions={sanctions} />}
            {isDriver && <DriverSections userId={user.id} />}
          </>
        }
        side={
          <>
            <Panel title={tr('Roles')} padded={false}>
              <DataTable
                bare
                rows={user.roles}
                rowKey={(r) => r}
                columns={[{ key: 'role', header: tr('Role'), render: (r) => <CellText>{humanizeEnum(r)}</CellText> }]}
              />
            </Panel>
            <UserDataRequestsPanel userId={user.id} />
          </>
        }
      />

      <SuspendUserDialog
        open={dialog === 'suspend'}
        user={user}
        onClose={() => setDialog(null)}
        onDone={() => done(tr('User suspended'), tr('{0} is signed out and cannot sign in.', user.fullName))}
      />
      <ReactivateUserDialog
        open={dialog === 'reactivate'}
        user={user}
        onClose={() => setDialog(null)}
        onDone={() => done(tr('User reactivated'), tr('{0} can sign in again.', user.fullName))}
      />
      <DeleteUserDialog
        open={dialog === 'delete'}
        user={user}
        onClose={() => setDialog(null)}
        onDone={() => {
          toast.show({ type: 'success', title: tr('User deleted'), message: tr('{0} was anonymized and the email can be used again.', user.fullName) });
          navigate('/admin/operations/users', { replace: true });
        }}
      />

      {isOwner && (
        <>
          <LockOwnerDialog
            open={dialog === 'lock'}
            user={user}
            onClose={() => setDialog(null)}
            onDone={() => done(tr('Owner locked'), tr('{0} can no longer sign in.', user.fullName))}
          />
          <UnlockOwnerDialog
            open={dialog === 'unlock'}
            user={user}
            activeLock={activeLock}
            onClose={() => setDialog(null)}
            onDone={() => done(tr('Owner unlocked'), tr('{0} can sign in again.', user.fullName))}
          />
        </>
      )}
    </>
  );
};
