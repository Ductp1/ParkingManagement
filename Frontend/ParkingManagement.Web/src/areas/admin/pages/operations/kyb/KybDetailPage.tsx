import React, { useEffect, useState } from 'react';
import { tr } from '@/i18n';
import { OwnerName, PersonName } from '../../../components/Names';
import { usePersonNames } from '../../../hooks/usePersonNames';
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
import { cityText, kybCode, shortTime } from './kybFormat';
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
  BusinessLicense: tr('Business licence'),
  IdCardFront: tr('Representative ID – front'),
  IdCardBack: tr('Representative ID – back'),
  LotLegalProof: tr('Lot legal proof'),
};

/** Blocker Q7: chủ bãi chọn dùng ĐKKD của hồ sơ đối tác nhưng hồ sơ đó không có (hoặc không có hồ sơ). */
export const partnerLicenceBlocker = (
  kyb: Pick<AdminKybApplicationDetailDto, 'businessLicenseFromPartner'>,
  partner: OwnerPartnerDocumentsDto | null | undefined
): string | null =>
  kyb.businessLicenseFromPartner && partner !== undefined && !hasPartnerBusinessLicense(partner)
    ? tr('The owner chose the business licence from the partner application, but none was found – request more info.')
    : null;
import type { KybSitePhotoDto } from '@/types/adminKyb';
import { KybRateCardPanel, rateCardBlocker } from './KybRateCardPanel';
import type { RateCardDto } from '@/types/adminLots';

const adminLabel = (id: number | null) => <PersonName id={id} />;

const buildTimeline = (kyb: AdminKybApplicationDetailDto, nameOf: (id: number | null) => string): TimelineEntry[] => {
  const s = kyb.status;
  const reviewed = `${formatDateTimeIct(kyb.reviewedAtUtc)} · ${nameOf(kyb.reviewedByUserId)}`;
  const entries: TimelineEntry[] = [
    { key: 'draft', title: tr('Draft created'), meta: tr('{0} · Owner', formatDateTimeIct(kyb.createdAtUtc)), state: s === KybStatus.Draft ? 'current' : 'done' },
    {
      key: 'submitted',
      title: tr('Submitted'),
      meta: formatDateTimeIct(kyb.submittedAtUtc),
      state: s === KybStatus.Draft ? 'upcoming' : s === KybStatus.Submitted ? 'current' : 'done',
    },
  ];
  if (kyb.fieldSurveyAtUtc) {
    entries.push({
      key: 'survey',
      title: kyb.fieldSurveyCompletedAtUtc ? tr('Field survey done') : tr('Field survey scheduled'),
      meta: formatDateTimeIct(kyb.fieldSurveyCompletedAtUtc ?? kyb.fieldSurveyAtUtc),
      state: kyb.fieldSurveyCompletedAtUtc ? 'done' : s === KybStatus.UnderReview ? 'current' : 'upcoming',
    });
  }
  if (s === KybStatus.Draft || s === KybStatus.Submitted) {
    entries.push({ key: 'review', title: tr('Under review'), state: 'upcoming' }, { key: 'approved', title: tr('Approved'), state: 'upcoming' });
  } else if (s === KybStatus.UnderReview) {
    entries.push(
      { key: 'review', title: tr('Under review'), meta: nameOf(kyb.reviewedByUserId), state: 'current' },
      { key: 'approved', title: tr('Approved'), state: 'upcoming' }
    );
  } else if (s === KybStatus.Approved) {
    entries.push({ key: 'approved', title: tr('Approved'), meta: reviewed, state: 'done' });
  } else if (s === KybStatus.Rejected) {
    entries.push({ key: 'rejected', title: tr('Rejected'), meta: reviewed, state: 'danger' });
  } else if (s === KybStatus.NeedsMoreInfo) {
    entries.push({ key: 'info', title: tr('Needs more info'), meta: reviewed, state: 'current' });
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
  const nameOf = usePersonNames([kyb.reviewedByUserId]);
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
  const blockers = underReview && !contractSigned ? [...kyb.approvalBlockers, tr('The signed lot contract is not uploaded yet.')] : kyb.approvalBlockers;

  const titleActions =
    kyb.status === KybStatus.Submitted ? (
      <AdminButton onClick={() => onAction('startReview')} title={tr('Become the reviewer and lock the application for the owner')}>
        {tr('Claim review')}
      </AdminButton>
    ) : underReview ? (
      <>
        <AdminButton variant="onNavy" onClick={() => onAction('requestInfo')}>
          {tr('Request more info')}
        </AdminButton>
      </>
    ) : kyb.status === KybStatus.Approved ? (
      <AdminButton variant="onNavy" onClick={() => navigate(lotPath)}>
        {tr('Open lot')}
      </AdminButton>
    ) : undefined;

  return (
    <>
      <AdminTitleBar
        title={lot.name}
        subtitle={tr('{0} · submitted {1}', kybCode(kyb.id), formatDateTimeIct(kyb.submittedAtUtc))}
        actions={
          <>
            <AuditTrailLink to={auditLogListLink({ entity: 'KybApplication', entityId: String(kyb.id) })} />
            {titleActions}
          </>
        }
      />

      {underReview && blockers.length > 0 && (
        <Banner tone="warning">
          {tr('Not ready to approve:')}{' '}{blockers.join(' ')}{' '}{tr('Approve from the lot contract panel below once everything is in place.')}
          {lot.activeSlotCount === 0 && (
            <>
              {' '}
              <button type="button" onClick={onDesignLayout} className="cursor-pointer font-bold underline">
                {tr('Design the parking layout')}
              </button>
            </>
          )}
        </Banner>
      )}
      {kyb.status === KybStatus.NeedsMoreInfo && (
        <Banner tone="warning">
          {tr('More info requested')}{' '}{formatDateTimeIct(kyb.reviewedAtUtc)}{' '}{tr('by')}{' '}{adminLabel(kyb.reviewedByUserId)}: {orEmpty(kyb.reviewNote)}{' '}{tr('· the owner can edit and resubmit.')}
        </Banner>
      )}
      {kyb.status === KybStatus.Approved && (
        <Banner tone="success">
          {tr('Approved')}{' '}{formatDateTimeIct(kyb.reviewedAtUtc)}{' '}{tr('by')}{' '}{adminLabel(kyb.reviewedByUserId)}
          {lotContract ? tr(' · lot contract {0} signed', lotContract.contractNumber) : ''}{' '}{tr('· lot status')}{' '}{lot.status}.
          {kyb.reviewNote ? tr(' Note: {0}', kyb.reviewNote) : ''}
        </Banner>
      )}
      {kyb.status === KybStatus.Rejected && (
        <Banner tone="danger">
          {tr('Rejected')}{' '}{formatDateTimeIct(kyb.reviewedAtUtc)}{' '}{tr('by')}{' '}{adminLabel(kyb.reviewedByUserId)}{' '}{tr('· Reason:')}{' '}{orEmpty(kyb.rejectReason)}
        </Banner>
      )}

      <SummaryRow
        items={[
          { label: tr('KYB status'), value: <StatusIndicator value={kyb.status} /> },
          { label: tr('Lot status'), value: <StatusIndicator value={lot.status} /> },
        ]}
        actions={
          underReview && (
            <>
              {surveyDue && (
                <AdminButton variant="secondary" icon="calendar" onClick={() => onAction('recordSurvey')}>
                  {tr('Record survey result')}
                </AdminButton>
              )}
              <AdminButton variant="secondary" icon="calendar" onClick={() => onAction('scheduleSurvey')}>
                {kyb.fieldSurveyAtUtc ? tr('Reschedule field survey') : tr('Schedule field survey')}
              </AdminButton>
              <AdminButton variant="destructive" onClick={() => onAction('reject')}>
                {tr('Reject')}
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
                {tr('The layout has {0} active slots but the lot declares {1} ({2}{3}).', formatNumber(lot.activeSlotCount), formatNumber(lot.totalSlots), lot.activeSlotCount > lot.totalSlots ? '+' : '', formatNumber(lot.activeSlotCount - lot.totalSlots))}
              </Banner>
            )}

            <LayoutReviewPanel lotId={lot.id} activeSlotCount={lot.activeSlotCount} onDesign={onDesignLayout} />

            <Panel title={tr('Documents')} description={tr('Business licence, fire safety certificate and site photos')}>
              <DetailList>
                <DetailRow label={tr('Business licence')}>
                  {kyb.businessLicenseFromPartner ? tr('From the partner application (below)') : <DocLink url={kyb.businessLicenseUrl} />}
                </DetailRow>
                <DetailRow label={tr('Fire safety certificate')}>
                  <DocLink url={kyb.fireSafetyCertificateUrl} />
                </DetailRow>
                <DetailRow label={tr('Site photos')}>{kyb.sitePhotoUrls.length > 0 ? tr('{0} photos', kyb.sitePhotoUrls.length) : '—'}</DetailRow>
              </DetailList>
              <h3 className="adm-type-body-strong mt-6 mb-2 text-(--admin-text-primary)">
                {partnerDocs
                  ? tr('Submitted with partner application {0} · {1}', partnerDocs.applicationCode, formatDateTimeIct(partnerDocs.submittedAtUtc))
                  : tr('Partner application documents')}
              </h3>
              {partnerDocs === undefined ? (
                <p className="adm-type-body-small text-(--admin-text-secondary)">
                  {partnerDocsFailed ? tr('Could not load the partner application documents.') : tr('Loading…')}
                </p>
              ) : reusedDocs.length === 0 ? (
                <p className="adm-type-body-small text-(--admin-text-secondary)">
                  {partnerDocs ? tr('No reusable documents.') : tr('This owner has no partner application – documents come from the KYB only.')}
                </p>
              ) : (
                <DetailList>
                  {reusedDocs.map((d) => (
                    <DetailRow key={d.id} label={PARTNER_DOC_LABELS[d.documentType] ?? d.documentType}>
                      <PartnerDocLink url={adminKybApi.partnerDocumentFileUrl(partnerDocs!.applicationId, d.id)} fileName={d.originalFileName} />
                    </DetailRow>
                  ))}
                  {partnerDocs && !reusedDocs.some((d) => d.documentType === 'LotLegalProof') && (
                    <DetailRow label={tr('Lot legal proof')}>{tr('Not reused – the lot address differs from the declared “{0}”', partnerDocs.primaryLotAddress)}</DetailRow>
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

            <Panel title={tr('Location check')} description={tr('Photo location compared with the lot address (warning above 500 m)')}>
              <DetailList>
                <DetailRow label={tr('Entered by owner')}>{hasGps ? `${kyb.photoLatitude!.toFixed(5)}, ${kyb.photoLongitude!.toFixed(5)}` : '—'}</DetailRow>
                <DetailRow label={tr('From photo EXIF')}>
                  {nearestExif
                    ? tr('{0}, {1} · {2} of {3} photos have a location', nearestExif.latitude!.toFixed(5), nearestExif.longitude!.toFixed(5), exifPhotos.length, sitePhotos!.length)
                    : sitePhotos === null
                      ? tr('Loading…')
                      : tr('No photo has a location')}
                </DetailRow>
                <DetailRow label={tr('Lot coordinates')}>{`${lot.latitude.toFixed(5)}, ${lot.longitude.toFixed(5)}`}</DetailRow>
                <DetailRow label={tr('Distance')}>
                  {kyb.gpsDistanceMeters !== null
                    ? tr('{0} m (entered)', formatNumber(Math.round(kyb.gpsDistanceMeters)))
                    : nearestExif
                      ? tr('{0} m (nearest photo)', formatNumber(Math.round(nearestExif.distanceMeters!)))
                      : '—'}{' '}
                  {(() => {
                    const meters = kyb.gpsDistanceMeters ?? nearestExif?.distanceMeters ?? null;
                    if (meters === null)
                      return sitePhotos === null ? null : <StatusIndicator tone="warning" label={tr('No GPS on photos')} />;
                    return meters > PHOTO_GPS_WARNING_METERS ? <StatusIndicator tone="warning" label={tr('Check location')} /> : null;
                  })()}
                </DetailRow>
              </DetailList>
            </Panel>

            <Panel id="field-survey" title={tr('Field survey')} description={tr('Whether a site visit is needed, when it is scheduled and its result')}>
              <DetailList>
                <DetailRow label={tr('Required')}>
                  {kyb.fieldSurveyRequired ? tr('Yes') : tr('No')}
                  {kyb.fieldSurveyMandatory ? tr(' · mandatory (over 50 slots)') : ''}
                </DetailRow>
                <DetailRow label={tr('Scheduled at')}>{formatDateTimeIct(kyb.fieldSurveyAtUtc)}</DetailRow>
                <DetailRow label={tr('Completed at')}>{formatDateTimeIct(kyb.fieldSurveyCompletedAtUtc)}</DetailRow>
                <DetailRow label={tr('Result')}>
                  {kyb.fieldSurveyPassed === true ? (
                    <StatusIndicator tone="success" label={tr('Passed')} />
                  ) : kyb.fieldSurveyPassed === false ? (
                    <StatusIndicator tone="danger" label={tr('Failed')} />
                  ) : (
                    '—'
                  )}
                </DetailRow>
                <DetailRow label={tr('Surveyor')}>{orEmpty(kyb.fieldSurveyorName)}</DetailRow>
                <DetailRow label={tr('Note')}>{orEmpty(kyb.fieldSurveyNote)}</DetailRow>
                <DetailRow label={tr('Report files')}>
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
            <Panel title={tr('Lot & owner')} action={{ label: tr('Open lot →'), to: lotPath }}>
              <DetailList>
                <DetailRow label={tr('Lot')}>{lot.name}</DetailRow>
                <DetailRow label={tr('Address')}>{lot.address}</DetailRow>
                <DetailRow label={tr('City')}>{cityText(lot.city, lot.district)}</DetailRow>
                <DetailRow label={tr('Total slots')}>{formatNumber(lot.totalSlots)}</DetailRow>
                <DetailRow label={tr('Active slots')}>{formatNumber(lot.activeSlotCount)}</DetailRow>
                <DetailRow label={tr('Max height')}>{tr('{0} cm', formatNumber(lot.maxHeightCm))}</DetailRow>
                <DetailRow label={tr('Opening hours')}>{`${shortTime(lot.openTime)} – ${shortTime(lot.closeTime)}`}</DetailRow>
                <DetailRow label={tr('Lot status')}>
                  <StatusIndicator value={lot.status} />
                </DetailRow>
                <DetailRow label={tr('Owner')}>
                  <OwnerName id={lot.ownerProfileId} />
                </DetailRow>
              </DetailList>
            </Panel>
            <Panel title={tr('Status timeline')} description={tr('Created, submitted, site visit and review dates')}>
              <Timeline entries={buildTimeline(kyb, nameOf)} />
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
        <AdminTitleBar title={tr('KYB Review')} />
        <QueryState
          status={Number.isInteger(kybId) && kybId > 0 ? query.status : 'empty'}
          error={query.error}
          onRetry={query.refetch}
          bare={false}
          copy={{
            emptyTitle: tr('KYB application not found'),
            emptyMessage: tr('Check the link or go back to the KYB Review list.'),
            errorTitle: tr('Could not load the KYB application'),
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
          title={tr('Parking layout – {0}', kyb.parkingLot.name)}
          subtitle={kybCode(kyb.id)}
          actions={
            <AdminButton
              variant="onNavy"
              onClick={() => {
                setDesigning(false);
                query.refetch();
              }}
            >
              {tr('Back to the KYB application')}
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
