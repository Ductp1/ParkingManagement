import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminLotContractsApi } from '@/api/adminLotContractsApi';
import { KybStatus, LotContractStatus } from '@/types/adminEnums';
import type { AdminKybApplicationDetailDto } from '@/types/adminKyb';
import type { LotContractDetailDto, LotContractSummaryDto } from '@/types/adminLotContracts';
import { AdminButton } from '../../../components/AdminButton';
import { ActionDialog } from '../../../components/ActionDialog';
import { DialogSummary } from '../../../components/AdminDialog';
import { Banner } from '../../../components/Banner';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { QueryState } from '../../../components/PageLayout';
import { Panel } from '../../../components/Panel';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { formatDateTimeIct, orEmpty } from '../../../utils/format';
import { ownerLabel } from '../kyb/kybFormat';
import { ApproveKybDialog, ContractTermsDialog, SignContractDialog } from './LotContractDialogs';
import { LotContractVersions } from './LotContractVersions';
import { bankText, percentText, templateKindLabel } from './lotContractFormat';

type Dialog = 'create' | 'revise' | 'sign' | 'approve' | 'cancel' | null;

interface LotContractPanelProps {
  kyb: AdminKybApplicationDetailDto;
  /** Hợp đồng chưa hủy của bãi (tìm theo parkingLotId), null nếu chưa lập. */
  summary: LotContractSummaryDto | null;
  /** Gọi sau mỗi thao tác – duyệt KYB đổi trạng thái hồ sơ nên trang KYB phải tải lại. */
  onChanged: () => void;
}

/**
 * Hợp đồng bãi trong KYB review (US-116): lập v1 khi KYB đang thẩm định, sửa (bàn bạc) ra v2, v3…,
 * tải bản đã ký lên (Signed), rồi duyệt KYB là bước riêng (tách khỏi design v9 ngày 30/11); hủy khi đối tác không đồng ý.
 * Nhận blockers vì nút duyệt chỉ bật khi hồ sơ đủ điều kiện.
 */
export const LotContractPanel: React.FC<LotContractPanelProps> = ({ kyb, summary, onChanged }) => {
  const toast = useAdminToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const detail = useAdminQuery(summary ? () => adminLotContractsApi.getById(summary.id) : null, [summary?.id, summary?.updatedAtUtc]);
  const contract = detail.data;
  const underReview = kyb.status === KybStatus.UnderReview;
  const pending = contract?.status === LotContractStatus.Pending;
  const signed = contract?.status === LotContractStatus.Signed;
  /** Phiên bản mới nhất (danh sách sắp xếp mới nhất trước). */
  const latest = contract?.versions[0];

  const done = (saved: LotContractDetailDto, title: string) => {
    toast.show({ type: 'success', title, message: `${saved.contractNumber} · ${saved.lotName}` });
    detail.refetch();
    onChanged();
  };
  const close = () => setDialog(null);

  const actions = !summary ? (
    underReview && <AdminButton onClick={() => setDialog('create')}>{tr('Create contract')}</AdminButton>
  ) : pending ? (
    <>
      <AdminButton variant="secondary" onClick={() => setDialog('cancel')}>
        {tr('Cancel contract')}
      </AdminButton>
      {underReview && (
        <>
          <AdminButton variant="secondary" onClick={() => setDialog('revise')}>
            {tr('Revise')}
          </AdminButton>
          <AdminButton onClick={() => setDialog('sign')}>{tr('Upload signed contract')}</AdminButton>
        </>
      )}
    </>
  ) : (
    // Đã ký nhưng KYB chưa duyệt: vẫn hủy được (KYB bị từ chối, tải nhầm bản scan) để lập hợp đồng mới.
    signed &&
    kyb.status !== KybStatus.Approved && (
      <>
        <AdminButton variant="secondary" onClick={() => setDialog('cancel')}>
          {tr('Cancel contract')}
        </AdminButton>
        {underReview && <AdminButton onClick={() => setDialog('approve')}>{tr('Approve KYB')}</AdminButton>}
      </>
    )
  );

  return (
    <Panel
      title={tr('Lot contract')}
      description={tr('Created and negotiated during review · upload the signed copy, then approve the KYB to activate the lot')}
      padded={false}
    >
      <div className="flex flex-col gap-3 px-4 py-3">
        {!summary && (
          <p className="adm-type-body-default m-0 text-(--admin-text-secondary)">
            {underReview
              ? tr('No contract yet. Create v1 from the active template, send it to the owner, revise until both sides agree.')
              : kyb.status === KybStatus.Submitted
                ? tr('Start the review to create the lot contract.')
                : tr('No lot contract.')}
          </p>
        )}
        {summary && !contract && (
          <QueryState
            status={detail.status}
            error={detail.error}
            onRetry={detail.refetch}
            copy={{ emptyTitle: tr('Contract not found'), emptyMessage: '', errorTitle: tr('Could not load the lot contract'), service: 'AdminService' }}
          />
        )}
        {contract && (
          <>
            {(pending || signed) && kyb.status === KybStatus.Rejected && (
              <Banner tone="warning">{tr('The KYB was rejected – cancel this contract.')}</Banner>
            )}
            {pending && kyb.status === KybStatus.NeedsMoreInfo && (
              <Banner tone="info">{tr('Waiting for the owner to resubmit KYB; the contract stays pending.')}</Banner>
            )}
            {pending && latest && latest.templateStatus === 'Retired' && (
              <Banner tone="info">
                {tr('Contract type "{0}" is retired – revise the contract and choose another type.', latest.templateName ?? `v${latest.templateVersion}`)}
              </Banner>
            )}
            <DetailList>
              <DetailRow label={tr('Contract')}>
                {contract.contractNumber} <StatusIndicator value={contract.status} />
              </DetailRow>
              <DetailRow label={tr('Contract type')}>
                {latest ? `${latest.templateName ?? `v${latest.templateVersion}`} · ${templateKindLabel(latest.templateKind)}` : '—'}
              </DetailRow>
              <DetailRow label={tr('Platform fee')}>{percentText(latest?.commissionRate ?? null)}</DetailRow>
              <DetailRow label={tr('Special terms')}>
                {latest?.specialTerms ? <span className="whitespace-pre-line">{latest.specialTerms}</span> : tr('None')}
              </DetailRow>
              <DetailRow label={tr('Party B')}>{tr('{0} · MST {1}', contract.businessName, contract.taxCode)}</DetailRow>
              <DetailRow label={tr('Payout account')}>{bankText(contract.bank)}</DetailRow>
              {contract.signedAtUtc && <DetailRow label={tr('Signed')}>{formatDateTimeIct(contract.signedAtUtc)}</DetailRow>}
              {contract.signedFileSha256 && (
                <DetailRow label={tr('Signed scan SHA-256')}>
                  <span className="break-all font-mono text-xs">{contract.signedFileSha256}</span>
                </DetailRow>
              )}
              {contract.cancelReason && <DetailRow label={tr('Cancel reason')}>{orEmpty(contract.cancelReason)}</DetailRow>}
            </DetailList>
          </>
        )}
        {actions && <div className="flex flex-wrap justify-end gap-2">{actions}</div>}
      </div>
      {contract && (
        <LotContractVersions contract={contract} onError={(message) => toast.show({ type: 'error', title: tr('Could not download the contract'), message })} />
      )}

      {dialog === 'create' && (
        <ContractTermsDialog
          target={{ mode: 'create', kybApplicationId: kyb.id, lotName: kyb.parkingLot.name, ownerLabel: ownerLabel(kyb.parkingLot.ownerProfileId) }}
          onClose={close}
          onDone={done}
        />
      )}
      {dialog === 'revise' && contract && <ContractTermsDialog target={{ mode: 'revise', contract }} onClose={close} onDone={done} />}
      {dialog === 'sign' && contract && <SignContractDialog contract={contract} onClose={close} onDone={done} />}
      {dialog === 'approve' && contract && (
        <ApproveKybDialog contract={contract} blockers={kyb.approvalBlockers} onClose={close} onDone={done} />
      )}
      {contract && (
        <ActionDialog
          open={dialog === 'cancel'}
          title={tr('Cancel lot contract')}
          description={tr('Use when the owner does not agree or the KYB is rejected. A new contract can be created later.')}
          confirmLabel={tr('Cancel contract')}
          cancelLabel={tr('Keep contract')}
          destructive
          field={{ label: tr('Reason'), required: true, requiredMessage: tr('A reason is required.'), placeholder: tr('Why is this contract cancelled?'), maxLength: 1000 }}
          onClose={close}
          onSubmit={async (reason) => done(await adminLotContractsApi.cancel(contract.id, { reason }), tr('Contract cancelled'))}
        >
          <DialogSummary title={`${contract.contractNumber} · ${contract.lotName}`} subtitle={contract.businessName} />
        </ActionDialog>
      )}
    </Panel>
  );
};
