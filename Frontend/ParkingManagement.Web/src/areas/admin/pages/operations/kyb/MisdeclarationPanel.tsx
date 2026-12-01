import React, { useState } from 'react';
import { tr } from '@/i18n';
import { PersonName } from '../../../components/Names';
import { adminKybApi } from '@/api/adminKybApi';
import { ParkingLotStatus } from '@/types/adminEnums';
import { MisdeclarationCaseStatus, type LotMisdeclarationCaseDto, type LotMisdeclarationDto } from '@/types/adminKyb';
import { AdminButton } from '../../../components/AdminButton';
import { Banner } from '../../../components/Banner';
import { CellMono, CellText, CellTwoLine, DataTable } from '../../../components/DataTable';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { QueryState } from '../../../components/PageLayout';
import { Panel } from '../../../components/Panel';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminToast } from '../../../hooks/useAdminToast';
import type { StatusTone } from '../../../utils/enumLabels';
import { humanizeEnum } from '../../../utils/enumLabels';
import { formatDateTimeIct, orEmpty } from '../../../utils/format';
import { MisdeclarationDialogs, type MisdeclarationDialogType } from './MisdeclarationDialogs';

const adminLabel = (id: number | null) => <PersonName id={id} />;

/** Warned không nằm trong bảng màu chung (enumLabels) → ghi đè; còn lại theo enum (Suspended/Banned đỏ, Resolved xanh). */
const caseTone = (status: string): StatusTone | undefined => (status === MisdeclarationCaseStatus.Warned ? 'warning' : undefined);

const CaseStatus: React.FC<{ c: LotMisdeclarationCaseDto }> = ({ c }) => (
  <span className="inline-flex flex-wrap items-center gap-2">
    <StatusIndicator value={c.status} tone={caseTone(c.status)} />
    {c.isOverdue && <StatusIndicator tone="danger" label={tr('Overdue')} />}
  </span>
);

const OpenCase: React.FC<{ view: LotMisdeclarationDto; c: LotMisdeclarationCaseDto; onAction: (t: MisdeclarationDialogType) => void }> = ({
  view,
  c,
  onAction,
}) => {
  const suspended = c.status === MisdeclarationCaseStatus.Suspended;
  return (
    <>
      {c.isOverdue && (
        <Banner tone="danger">
          {suspended ? tr('Explanation') : tr('Fix')}{' '}{tr('deadline passed')}{' '}{formatDateTimeIct(c.dueAtUtc)}{tr('. Nothing happens automatically – decide the next step.')}
        </Banner>
      )}
      <DetailList>
        <DetailRow label={tr('Case')}>#{c.id}</DetailRow>
        <DetailRow label={tr('Status')}>
          <CaseStatus c={c} />
        </DetailRow>
        <DetailRow label={tr('Severity')}>{humanizeEnum(c.severity)}</DetailRow>
        <DetailRow label={tr('What was misdeclared')}>{humanizeEnum(c.category)}</DetailRow>
        <DetailRow label={tr('Finding')}>{c.finding}</DetailRow>
        <DetailRow label={tr('Opened')}>{`${formatDateTimeIct(c.openedAtUtc)} · ${adminLabel(c.openedByUserId)}`}</DetailRow>
        {c.escalatedAtUtc && <DetailRow label={tr('Escalated')}>{`${formatDateTimeIct(c.escalatedAtUtc)} · ${orEmpty(c.escalationNote)}`}</DetailRow>}
        <DetailRow label={suspended ? tr('Explanation due ({0} h)', view.responseWindowHours) : tr('Fix deadline')}>{formatDateTimeIct(c.dueAtUtc)}</DetailRow>
      </DetailList>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {!suspended && (
          <AdminButton variant="destructive" onClick={() => onAction('escalate')}>
            {tr('Escalate to suspension')}
          </AdminButton>
        )}
        <AdminButton variant="destructive" onClick={() => onAction('ban')}>
          {tr('Ban owner')}
        </AdminButton>
        <AdminButton onClick={() => onAction('resolve')}>{suspended ? tr('Resolve & reinstate') : tr('Resolve')}</AdminButton>
      </div>
    </>
  );
};

const History: React.FC<{ cases: LotMisdeclarationCaseDto[] }> = ({ cases }) => (
  <DataTable
    bare
    rows={cases}
    rowKey={(c) => c.id}
    columns={[
      { key: 'id', header: tr('Case'), width: 64, render: (c) => <CellMono>#{c.id}</CellMono> },
      { key: 'status', header: tr('Status'), width: 150, render: (c) => <CaseStatus c={c} /> },
      {
        key: 'what',
        header: tr('Finding'),
        render: (c) => <CellTwoLine primary={`${humanizeEnum(c.severity)} · ${humanizeEnum(c.category)}`} secondary={c.finding} />,
      },
      {
        key: 'when',
        header: tr('Opened / closed'),
        width: 190,
        render: (c) => <CellTwoLine primary={formatDateTimeIct(c.openedAtUtc)} secondary={c.closedAtUtc ? formatDateTimeIct(c.closedAtUtc) : tr('due {0}', formatDateTimeIct(c.dueAtUtc))} />,
      },
      { key: 'note', header: tr('Conclusion'), render: (c) => <CellText>{orEmpty(c.resolutionNote)}</CellText> },
    ]}
  />
);

/**
 * Operations / KYB Review / Detail – panel Misdeclaration (US-056): case đang mở của bãi đã duyệt (cảnh báo kèm hạn sửa / tạm khóa
 * kèm hạn giải trình 24h), thao tác chuyển cấp – khôi phục – cấm chủ bãi, và lịch sử case. Quá hạn chỉ gắn cờ Overdue.
 */
export const MisdeclarationPanel: React.FC<{
  lotId: number;
  /** Gọi sau mỗi thao tác thành công – trạng thái bãi trong hồ sơ KYB có thể đã đổi. */
  onChanged: () => void;
}> = ({ lotId, onChanged }) => {
  const toast = useAdminToast();
  const [dialog, setDialog] = useState<MisdeclarationDialogType | null>(null);
  const query = useAdminQuery(() => adminKybApi.getMisdeclaration(lotId), [lotId]);
  const view = query.data;

  const lotActive = view?.parkingLot.status === ParkingLotStatus.Active;

  return (
    <Panel title={tr('Misdeclaration')} description={tr('Warning with a fix deadline, suspension with a 24 h explanation, owner ban')}>
      {!view ? (
        <QueryState
          status={query.status}
          error={query.error}
          onRetry={query.refetch}
          copy={{
            emptyTitle: tr('No misdeclaration data'),
            emptyMessage: tr('The lot was not found.'),
            errorTitle: tr('Could not load misdeclaration cases'),
            service: 'ParkingService',
          }}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {view.openCase ? (
            <OpenCase view={view} c={view.openCase} onAction={setDialog} />
          ) : lotActive ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="adm-type-body-regular-12 text-(--admin-text-secondary)">
                {tr('No open case. Report a wrong address, fake photos or inflated capacity found after approval.')}
              </span>
              <AdminButton variant="destructive" onClick={() => setDialog('report')}>
                {tr('Report misdeclaration')}
              </AdminButton>
            </div>
          ) : (
            <Banner tone={view.parkingLot.status === ParkingLotStatus.Suspended ? 'danger' : 'info'}>
              {tr('Lot status')}{' '}{humanizeEnum(view.parkingLot.status)}{' '}{tr('· misdeclaration cases can only be opened for Active lots.')}
            </Banner>
          )}
          {view.cases.length > 0 && <History cases={view.cases} />}
          <MisdeclarationDialogs
            view={view}
            open={dialog}
            onClose={() => setDialog(null)}
            onDone={(title, message) => {
              toast.show({ type: 'success', title, message });
              query.refetch();
              onChanged();
            }}
          />
        </div>
      )}
    </Panel>
  );
};
