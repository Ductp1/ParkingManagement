import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { adminKybApi } from '@/api/adminKybApi';
import { adminLotContractsApi } from '@/api/adminLotContractsApi';
import { adminLotsApi } from '@/api/adminLotsApi';
import { KybStatus, LotContractStatus } from '@/types/adminEnums';
import type { AdminKybApplicationDetailDto } from '@/types/adminKyb';
import type { LotContractSummaryDto } from '@/types/adminLotContracts';
import { AdminTitleBar } from '../../../layout/AdminTitleBar';
import { AdminButton } from '../../../components/AdminButton';
import { Banner } from '../../../components/Banner';
import { DetailColumns, QueryState, SummaryRow } from '../../../components/PageLayout';
import { Panel } from '../../../components/Panel';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { Timeline, type TimelineEntry } from '../../../components/Timeline';
import { useAdminQuery } from '../../../hooks/useAdminQuery';
import { useAdminBreadcrumb } from '../../../hooks/useAdminBreadcrumb';
import { useAdminToast } from '../../../hooks/useAdminToast';
import { formatDateTimeIct, formatNumber, orEmpty } from '../../../utils/format';
import { cityText, kybCode, ownerLabel, shortTime } from './kybFormat';
import { KybDialogs, type KybDialogType } from './KybDialogs';
import { AuditTrailLink } from '../../../components/AuditTrailLink';
import { auditLogListLink } from '../../access/auditLogFormat';
import { LotContractPanel } from '../lot-contracts/LotContractPanel';
import { MisdeclarationPanel } from './MisdeclarationPanel';
import { LayoutReviewPanel } from './LayoutReviewPanel';
import { LayoutTab } from '../lots/layout/LotLayoutTab';
import { DocLink, PartnerDocLink, PHOTO_GPS_WARNING_METERS, SitePhotoTile } from './KybDocuments';
import type { OwnerPartnerDocumentsDto } from '@/types/partnerDocuments';
import { hasPartnerBusinessLicense, reusablePartnerDocuments } from '@/utils/partnerDocuments';

const PARTNER_DOC_LABELS: Record<string, string> = {
  BusinessLicense: 'Business licence',
  IdCardFront: 'Representative ID – front',
  IdCardBack: 'Representative ID – back',
  LotLegalProof: 'Lot legal proof',
};

/** Blocker Q7: chủ bãi chọn dùng ĐKKD của hồ sơ đối tác nhưng hồ sơ đó không có (hoặc không có hồ sơ). */
export const partnerLicenceBlocker = (
  kyb: Pick<AdminKybApplicationDetailDto, 'businessLicenseFromPartner'>,
  partner: OwnerPartnerDocumentsDto | null | undefined
): string | null =>
  kyb.businessLicenseFromPartner && partner !== undefined && !hasPartnerBusinessLicense(partner)
    ? 'The owner chose the business licence from the partner application, but none was found – request more info.'
    : null;
import type { KybSitePhotoDto } from '@/types/adminKyb';
import { KybRateCardPanel, rateCardBlocker } from './KybRateCardPanel';
import type { RateCardDto } from '@/types/adminLots';

const adminLabel = (id: number | null) => (id ? `Admin #${id}` : '—');

const buildTimeline = (kyb: AdminKybApplicationDetailDto): TimelineEntry[] => {
  const s = kyb.status;
  const reviewed = `${formatDateTimeIct(kyb.reviewedAtUtc)} · ${adminLabel(kyb.reviewedByUserId)}`;
  const entries: TimelineEntry[] = [
    { key: 'draft', title: 'Draft created', meta: `${formatDateTimeIct(kyb.createdAtUtc)} · Owner`, state: s === KybStatus.Draft ? 'current' : 'done' },
    {
      key: 'submitted',
      title: 'Submitted',
      meta: formatDateTimeIct(kyb.submittedAtUtc),
      state: s === KybStatus.Draft ? 'upcoming' : s === KybStatus.Submitted ? 'current' : 'done',
    },
  ];
  if (kyb.fieldSurveyAtUtc) {
    entries.push({
      key: 'survey',
      title: kyb.fieldSurveyCompletedAtUtc ? 'Field survey done' : 'Field survey scheduled',
      meta: formatDateTimeIct(kyb.fieldSurveyCompletedAtUtc ?? kyb.fieldSurveyAtUtc),
      state: kyb.fieldSurveyCompletedAtUtc ? 'done' : s === KybStatus.UnderReview ? 'current' : 'upcoming',
    });
  }
  if (s === KybStatus.Draft || s === KybStatus.Submitted) {
    entries.push({ key: 'review', title: 'Under review', state: 'upcoming' }, { key: 'approved', title: 'Approved', state: 'upcoming' });
  } else if (s === KybStatus.UnderReview) {
    entries.push(
      { key: 'review', title: 'Under review', meta: adminLabel(kyb.reviewedByUserId), state: 'current' },
      { key: 'approved', title: 'Approved', state: 'upcoming' }
    );
  } else if (s === KybStatus.Approved) {
    entries.push({ key: 'approved', title: 'Approved', meta: reviewed, state: 'done' });
  } else if (s === KybStatus.Rejected) {
    entries.push({ key: 'rejected', title: 'Rejected', meta: reviewed, state: 'danger' });
  } else if (s === KybStatus.NeedsMoreInfo) {
    entries.push({ key: 'info', title: 'Needs more info', meta: reviewed, state: 'current' });
  }
  return entries;
};

const KybDetailBody: React.FC<{
  kyb: AdminKybApplicationDetailDto;
  /** Hợp đồng chưa hủy của bãi (US-116), null nếu chưa lập. */
  lotContract: LotContractSummaryDto | null;
  /** Bảng giá của bãi; null khi đang tải. */
  rateCards: RateCardDto[] | null;
  /** EXIF từng ảnh hiện trường; null khi đang tải / lỗi. */
  sitePhotos: KybSitePhotoDto[] | null;
  /** Q7: giấy tờ hồ sơ đối tác của chủ bãi; undefined khi đang tải, null khi không có hồ sơ. */
  partnerDocs: OwnerPartnerDocumentsDto | null | undefined;
  partnerDocsFailed: boolean;
  onAction: (t: KybDialogType) => void;
  /** Gọi sau thao tác hợp đồng (ký hợp đồng = duyệt KYB nên phải tải lại hồ sơ). */
  onContractChanged: () => void;
  /** Gọi sau thao tác khai báo sai (US-056) – trạng thái bãi đổi nên tải lại hồ sơ. */
  onLotChanged: () => void;
  /** Mở trình thiết kế sơ đồ ngay trong hồ sơ. */
  onDesignLayout: () => void;
}> = ({ kyb, lotContract, rateCards, sitePhotos, partnerDocs, partnerDocsFailed, onAction, onContractChanged, onLotChanged, onDesignLayout }) => {
  const navigate = useNavigate();
  const lot = kyb.parkingLot;
  const lotPath = `/admin/operations/parking-lots/${lot.id}`;
  const hasGps = kyb.photoLatitude !== null && kyb.photoLongitude !== null;
  // Vị trí đọc từ EXIF ảnh (ưu tiên ảnh gần bãi nhất) khi chủ bãi không nhập tay tọa độ.
  const exifPhotos = (sitePhotos ?? []).filter((p) => p.distanceMeters !== null);
  const nearestExif = exifPhotos.length ? exifPhotos.reduce((a, b) => (b.distanceMeters! < a.distanceMeters! ? b : a)) : null;
  const photoMeta = new Map((sitePhotos ?? []).map((p) => [p.url, p]));
  const underReview = kyb.status === KybStatus.UnderReview;
  const surveyDue = underReview && kyb.fieldSurveyAtUtc !== null && kyb.fieldSurveyCompletedAtUtc === null;
  const contractSigned = lotContract?.status === LotContractStatus.Signed;
  // Điều kiện duyệt của ParkingService + hợp đồng bãi đã ký (design v9: tải bản đã ký = duyệt).
  const reusedDocs = reusablePartnerDocuments(partnerDocs, lot.address);
  const blockers = underReview && !contractSigned ? [...kyb.approvalBlockers, 'The signed lot contract is not uploaded yet.'] : kyb.approvalBlockers;

  const titleActions =
    kyb.status === KybStatus.Submitted ? (
      <AdminButton onClick={() => onAction('startReview')} title="Become the reviewer and lock the application for the owner">
        Claim review
      </AdminButton>
    ) : underReview ? (
      <>
        <AdminButton variant="onNavy" onClick={() => onAction('requestInfo')}>
          Request more info
        </AdminButton>
      </>
    ) : kyb.status === KybStatus.Approved ? (
      <AdminButton variant="onNavy" onClick={() => navigate(lotPath)}>
        Open lot
      </AdminButton>
    ) : undefined;

  return (
    <>
      <AdminTitleBar
        title={lot.name}
        subtitle={`${kybCode(kyb.id)} · Lot #${lot.id} · submitted ${formatDateTimeIct(kyb.submittedAtUtc)}`}
        actions={
          <>
            <AuditTrailLink to={auditLogListLink({ entity: 'KybApplication', entityId: String(kyb.id) })} />
            {titleActions}
          </>
        }
      />

      {underReview && blockers.length > 0 && (
        <Banner tone="warning">
          Not ready to approve: {blockers.join(' ')} Approve from the lot contract panel below once everything is in place.
          {lot.activeSlotCount === 0 && (
            <>
              {' '}
              <button type="button" onClick={onDesignLayout} className="cursor-pointer font-bold underline">
                Design the parking layout
              </button>
            </>
          )}
        </Banner>
      )}
      {kyb.status === KybStatus.NeedsMoreInfo && (
        <Banner tone="warning">
          More info requested {formatDateTimeIct(kyb.reviewedAtUtc)} by {adminLabel(kyb.reviewedByUserId)}: {orEmpty(kyb.reviewNote)} · the owner can edit
          and resubmit.
        </Banner>
      )}
      {kyb.status === KybStatus.Approved && (
        <Banner tone="success">
          Approved {formatDateTimeIct(kyb.reviewedAtUtc)} by {adminLabel(kyb.reviewedByUserId)}
          {lotContract ? ` · lot contract ${lotContract.contractNumber} signed` : ''} · lot status {lot.status}.
          {kyb.reviewNote ? ` Note: ${kyb.reviewNote}` : ''}
        </Banner>
      )}
      {kyb.status === KybStatus.Rejected && (
        <Banner tone="danger">
          Rejected {formatDateTimeIct(kyb.reviewedAtUtc)} by {adminLabel(kyb.reviewedByUserId)} · RejectReason: {orEmpty(kyb.rejectReason)}
        </Banner>
      )}

      <SummaryRow
        items={[
          { label: 'KYB status', value: <StatusIndicator value={kyb.status} /> },
          { label: 'Lot status', value: <StatusIndicator value={lot.status} /> },
        ]}
        actions={
          underReview && (
            <>
              {surveyDue ? (
                <AdminButton variant="secondary" icon="calendar" onClick={() => onAction('recordSurvey')}>
                  Record survey result
                </AdminButton>
              ) : (
                <AdminButton variant="secondary" icon="calendar" onClick={() => onAction('scheduleSurvey')}>
                  {kyb.fieldSurveyAtUtc ? 'Reschedule field survey' : 'Schedule field survey'}
                </AdminButton>
              )}
              <AdminButton variant="destructive" onClick={() => onAction('reject')}>
                Reject
              </AdminButton>
            </>
          )
        }
      />

      <DetailColumns
        main={
          <>
            {kyb.status !== KybStatus.Draft && <LotContractPanel kyb={kyb} summary={lotContract} onChanged={onContractChanged} />}

            {kyb.status === KybStatus.Approved && <MisdeclarationPanel lotId={lot.id} onChanged={onLotChanged} />}

            {lot.activeSlotCount > 0 && lot.activeSlotCount !== lot.totalSlots && (
              <Banner tone="warning">
                {`The layout has ${formatNumber(lot.activeSlotCount)} active slots but the lot declares ${formatNumber(lot.totalSlots)} (${lot.activeSlotCount > lot.totalSlots ? '+' : ''}${formatNumber(lot.activeSlotCount - lot.totalSlots)}).`}
              </Banner>
            )}

            <LayoutReviewPanel lotId={lot.id} activeSlotCount={lot.activeSlotCount} onDesign={onDesignLayout} />

            <Panel title="Documents" description="Business licence, fire safety certificate and site photos">
              <DetailList>
                <DetailRow label="Business licence">
                  {kyb.businessLicenseFromPartner ? 'From the partner application (below)' : <DocLink url={kyb.businessLicenseUrl} />}
                </DetailRow>
                <DetailRow label="Fire safety certificate">
                  <DocLink url={kyb.fireSafetyCertificateUrl} />
                </DetailRow>
                <DetailRow label="Site photos">{kyb.sitePhotoUrls.length > 0 ? `${kyb.sitePhotoUrls.length} photos` : '—'}</DetailRow>
              </DetailList>
              <h3 className="adm-type-body-strong mt-6 mb-2 text-(--admin-text-primary)">
                {partnerDocs
                  ? `Submitted with partner application ${partnerDocs.applicationCode} · ${formatDateTimeIct(partnerDocs.submittedAtUtc)}`
                  : 'Partner application documents'}
              </h3>
              {partnerDocs === undefined ? (
                <p className="adm-type-body-small text-(--admin-text-secondary)">
                  {partnerDocsFailed ? 'Could not load the partner application documents (AdminService).' : 'Loading…'}
                </p>
              ) : reusedDocs.length === 0 ? (
                <p className="adm-type-body-small text-(--admin-text-secondary)">
                  {partnerDocs ? 'No reusable documents.' : 'This owner has no partner application – documents come from the KYB only.'}
                </p>
              ) : (
                <DetailList>
                  {reusedDocs.map((d) => (
                    <DetailRow key={d.id} label={PARTNER_DOC_LABELS[d.documentType] ?? d.documentType}>
                      <PartnerDocLink url={adminKybApi.partnerDocumentFileUrl(partnerDocs!.applicationId, d.id)} fileName={d.originalFileName} />
                    </DetailRow>
                  ))}
                  {partnerDocs && !reusedDocs.some((d) => d.documentType === 'LotLegalProof') && (
                    <DetailRow label="Lot legal proof">{`Not reused – the lot address differs from the declared “${partnerDocs.primaryLotAddress}”`}</DetailRow>
                  )}
                </DetailList>
              )}
              {kyb.sitePhotoUrls.length > 0 && (
                <div className="mt-6 flex flex-wrap gap-3">
                  {kyb.sitePhotoUrls.map((url) => (
                    <SitePhotoTile key={url} url={url} meta={photoMeta.get(url)} lot={lot} />
                  ))}
                </div>
              )}
            </Panel>

            <KybRateCardPanel cards={rateCards} />

            <Panel title="Location check" description="Photo location compared with the lot address (warning above 500 m)">
              <DetailList>
                <DetailRow label="Entered by owner">{hasGps ? `${kyb.photoLatitude!.toFixed(5)}, ${kyb.photoLongitude!.toFixed(5)}` : '—'}</DetailRow>
                <DetailRow label="From photo EXIF">
                  {nearestExif
                    ? `${nearestExif.latitude!.toFixed(5)}, ${nearestExif.longitude!.toFixed(5)} · ${exifPhotos.length} of ${sitePhotos!.length} photos have a location`
                    : sitePhotos === null
                      ? 'Loading…'
                      : 'No photo has a location'}
                </DetailRow>
                <DetailRow label="Lot coordinates">{`${lot.latitude.toFixed(5)}, ${lot.longitude.toFixed(5)}`}</DetailRow>
                <DetailRow label="Distance">
                  {kyb.gpsDistanceMeters !== null
                    ? `${formatNumber(Math.round(kyb.gpsDistanceMeters))} m (entered)`
                    : nearestExif
                      ? `${formatNumber(Math.round(nearestExif.distanceMeters!))} m (nearest photo)`
                      : '—'}{' '}
                  {(() => {
                    const meters = kyb.gpsDistanceMeters ?? nearestExif?.distanceMeters ?? null;
                    if (meters === null)
                      return sitePhotos === null ? null : <StatusIndicator tone="warning" label="No GPS on photos" />;
                    return meters > PHOTO_GPS_WARNING_METERS ? <StatusIndicator tone="warning" label="Check location" /> : null;
                  })()}
                </DetailRow>
              </DetailList>
            </Panel>

            <Panel id="field-survey" title="Field survey" description="Whether a site visit is needed, when it is scheduled and its result">
              <DetailList>
                <DetailRow label="Required">
                  {kyb.fieldSurveyRequired ? 'Yes' : 'No'}
                  {kyb.fieldSurveyMandatory ? ' · mandatory (over 50 slots)' : ''}
                </DetailRow>
                <DetailRow label="Scheduled at">{formatDateTimeIct(kyb.fieldSurveyAtUtc)}</DetailRow>
                <DetailRow label="Completed at">{formatDateTimeIct(kyb.fieldSurveyCompletedAtUtc)}</DetailRow>
                <DetailRow label="Result">
                  {kyb.fieldSurveyPassed === true ? (
                    <StatusIndicator tone="success" label="Passed" />
                  ) : kyb.fieldSurveyPassed === false ? (
                    <StatusIndicator tone="danger" label="Failed" />
                  ) : (
                    '—'
                  )}
                </DetailRow>
                <DetailRow label="Surveyor">{orEmpty(kyb.fieldSurveyorName)}</DetailRow>
                <DetailRow label="Note">{orEmpty(kyb.fieldSurveyNote)}</DetailRow>
                <DetailRow label="Report files">
                  {kyb.surveyReportUrls?.length ? (
                    <span className="flex flex-col items-start gap-1">
                      {kyb.surveyReportUrls.map((url) => (
                        <DocLink key={url} url={url} />
                      ))}
                    </span>
                  ) : (
                    '—'
                  )}
                </DetailRow>
              </DetailList>
            </Panel>

          </>
        }
        side={
          <>
            <Panel title="Lot & owner" action={{ label: 'Open lot →', to: lotPath }}>
              <DetailList>
                <DetailRow label="Lot">{lot.name}</DetailRow>
                <DetailRow label="Address">{lot.address}</DetailRow>
                <DetailRow label="City">{cityText(lot.city, lot.district)}</DetailRow>
                <DetailRow label="Total slots">{formatNumber(lot.totalSlots)}</DetailRow>
                <DetailRow label="Active slots">{formatNumber(lot.activeSlotCount)}</DetailRow>
                <DetailRow label="Max height">{`${formatNumber(lot.maxHeightCm)} cm`}</DetailRow>
                <DetailRow label="Opening hours">{`${shortTime(lot.openTime)} – ${shortTime(lot.closeTime)}`}</DetailRow>
                <DetailRow label="Lot status">
                  <StatusIndicator value={lot.status} />
                </DetailRow>
                <DetailRow label="Owner">{ownerLabel(lot.ownerProfileId)}</DetailRow>
              </DetailList>
            </Panel>
            <Panel title="Status timeline" description="Created, submitted, site visit and review dates">
              <Timeline entries={buildTimeline(kyb)} />
            </Panel>
          </>
        }
      />
    </>
  );
};

/** Operations / KYB Review / Detail (US-055 + US-116 v9): 4 phần hồ sơ, hợp đồng bãi (bàn bạc + ký = duyệt) và các thao tác chuyển trạng thái. */
export const KybDetailPage: React.FC = () => {
  const { id } = useParams();
  const kybId = Number(id);
  const toast = useAdminToast();
  const [dialog, setDialog] = useState<KybDialogType | null>(null);
  const [designing, setDesigning] = useState(false);

  const query = useAdminQuery(Number.isInteger(kybId) && kybId > 0 ? () => adminKybApi.getById(kybId) : null, [kybId]);
  const lotId = query.data?.parkingLot.id ?? null;
  const contracts = useAdminQuery(lotId ? () => adminLotContractsApi.list({ parkingLotId: lotId, page: 1, pageSize: 10 }) : null, [lotId]);
  const lotContract = contracts.data?.items.find((c) => c.status !== LotContractStatus.Cancelled) ?? null;
  // US-055 AC2: AdminService từ chối ký khi bãi chưa có bảng giá đang hiệu lực – báo trước cho Admin.
  const rateCards = useAdminQuery(lotId ? () => adminLotsApi.rateCards(lotId) : null, [lotId]);
  const sitePhotos = useAdminQuery(query.data ? () => adminKybApi.sitePhotos(kybId) : null, [kybId, query.data?.sitePhotoUrls.join('|')]);
  const ownerId = query.data?.parkingLot.ownerProfileId ?? null;
  const partnerDocs = useAdminQuery(ownerId ? () => adminKybApi.partnerDocuments(ownerId) : null, [ownerId]);

  useAdminBreadcrumb(Number.isInteger(kybId) ? kybCode(kybId) : null);

  // Thông báo trỏ tới …#field-survey: cuộn tới đúng mục khi hồ sơ đã tải xong.
  const { hash } = useLocation();
  const loaded = !!query.data;
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'start' });
  }, [loaded, hash]);

  if (!query.data) {
    return (
      <>
        <AdminTitleBar title="KYB Review" />
        <QueryState
          status={Number.isInteger(kybId) && kybId > 0 ? query.status : 'empty'}
          error={query.error}
          onRetry={query.refetch}
          bare={false}
          copy={{
            emptyTitle: 'KYB application not found',
            emptyMessage: 'Check the link or go back to the KYB Review list.',
            errorTitle: 'Could not load the KYB application',
            service: 'ParkingService',
          }}
        />
      </>
    );
  }

  // Đang tải / lỗi → undefined (chưa kết luận, không thêm blocker); 204 → null (không có hồ sơ đối tác để dùng lại).
  const partnerDocsValue = partnerDocs.isFetching || partnerDocs.error ? undefined : (partnerDocs.data ?? null);
  const extraBlockers = [
    rateCards.data ? rateCardBlocker(rateCards.data) : null,
    partnerLicenceBlocker(query.data, partnerDocsValue),
  ].filter((b): b is string => b !== null);
  const kyb = extraBlockers.length ? { ...query.data, approvalBlockers: [...query.data.approvalBlockers, ...extraBlockers] } : query.data;

  // Hiện trong trang (không phải hộp thoại) để phím tắt và hộp thoại của trình thiết kế hoạt động bình thường.
  if (designing) {
    return (
      <>
        <AdminTitleBar
          title={`Parking layout – ${kyb.parkingLot.name}`}
          subtitle={`${kybCode(kyb.id)} · Lot #${kyb.parkingLot.id}`}
          actions={
            <AdminButton
              variant="onNavy"
              onClick={() => {
                setDesigning(false);
                query.refetch();
              }}
            >
              Back to the KYB application
            </AdminButton>
          }
        />
        <LayoutTab lotId={kyb.parkingLot.id} />
      </>
    );
  }

  return (
    <>
      <KybDetailBody
        kyb={kyb}
        lotContract={lotContract}
        rateCards={rateCards.data ?? null}
        sitePhotos={sitePhotos.data ?? null}
        partnerDocs={partnerDocsValue}
        partnerDocsFailed={partnerDocs.error !== null}
        onAction={setDialog}
        onContractChanged={() => {
          query.refetch();
          contracts.refetch();
        }}
        onLotChanged={query.refetch}
        onDesignLayout={() => setDesigning(true)}
      />
      <KybDialogs
        kyb={query.data}
        open={dialog}
        onClose={() => setDialog(null)}
        onDone={(title, message) => {
          toast.show({ type: 'success', title, message });
          query.refetch();
        }}
      />
    </>
  );
};
