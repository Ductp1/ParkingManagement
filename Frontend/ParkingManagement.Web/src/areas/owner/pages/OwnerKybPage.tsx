import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Building2,
  Plus,
  Save,
  Send,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Trash2,
  Calendar,
  FileCheck2,
  DollarSign,
  LayoutGrid,
  ExternalLink,
} from 'lucide-react';
import { useAppSelector } from '@/store';
import { ownerLotsApi } from '@/api/ownerLotsApi';
import { ownerKybApi } from '@/api/ownerKybApi';
import type {
  OwnerParkingLotItemDto,
  KybApplicationDto,
  SaveKybDraftRequest,
  SubmitKybApplicationRequest,
} from '@/types/ownerKyb';
import { lotReferenceCoordinates } from '../utils/kybGps';
import { KybStepIndicator } from '../components/KybStepIndicator';
import { KybStatusBanner } from '../components/KybStatusBanner';
import { OwnerSurveyStatus } from '../components/OwnerSurveyStatus';
import { DocumentUploadCard } from '../components/DocumentUploadCard';
import { DocumentStatusBadge } from '../components/DocumentStatusBadge';
import { GpsCoordinateChecker } from '../components/GpsCoordinateChecker';
import { RegisterLotModal } from '../components/RegisterLotModal';
import { useAuthorizedFileUrl } from '@/utils/authorizedFile';
import type { UploadedDocumentInfo } from '@/api/fileUploadApi';
import { toLocalDateTimeInput } from '../utils/localDateTime';
import { useDraftAutosave } from '../hooks/useDraftAutosave';
import { openAuthorizedFile } from '@/utils/authorizedFile';
import { ownerPricingApi, type RateCardDetailDto } from '@/api/ownerPricingApi';
import { RateCardModal } from '../components/pricing/RateCardModal';
import { neverPriced, rateCardPhase } from '@/utils/rateCardPhase';
import type { OwnerPartnerDocumentsDto } from '@/types/partnerDocuments';
import { hasPartnerBusinessLicense, PARTNER_DOCUMENT_LABELS, reusablePartnerDocuments } from '@/utils/partnerDocuments';
import { firstKybError, kybStepError, type KybStep, type KybWizardState } from '../utils/kybWizard';

/** Ảnh hiện trường: tải kèm token (img src thẳng bị 401). */
const SitePhotoThumb: React.FC<{ url: string; alt: string }> = ({ url, alt }) => {
  const heic = /\.hei[cf]$/i.test(url);
  const { src, failed } = useAuthorizedFileUrl(heic ? null : url);
  if (heic) {
    return (
      <div className="w-full h-32 bg-slate-800 text-slate-300 flex items-center justify-center text-center p-3 text-[11px]">
        Ảnh HEIC đã lưu – trình duyệt không xem trước được định dạng này
      </div>
    );
  }
  if (src) {
    return <img src={src} alt={alt} className="w-full h-32 object-cover opacity-90 group-hover:opacity-100 transition-opacity" />;
  }
  return (
    <div className="w-full h-32 bg-slate-800 text-slate-300 flex items-center justify-center text-center p-3 text-[11px]">
      {failed ? 'Không tải được ảnh – thử tải lại trang' : 'Đang tải ảnh…'}
    </div>
  );
};

export const OwnerKybPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAppSelector((s) => s.auth);

  // ID của Owner (mặc định lấy theo tài khoản đăng nhập hoặc fallback 2 cho môi trường demo)
  // OwnerProfile.Id của chủ bãi đang đăng nhập (KHÔNG phải User.Id); 0 = tài khoản không có hồ sơ chủ bãi → API trả lỗi thay vì đọc nhầm tenant khác.
  const ownerProfileId = user?.ownerProfileId ?? 0;

  // Danh sách bãi đỗ của chủ bãi
  const [lots, setLots] = useState<OwnerParkingLotItemDto[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [loadingLots, setLoadingLots] = useState(true);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);

  // Dữ liệu hồ sơ KYB
  const [currentStep, setCurrentStep] = useState(1);
  const [kybData, setKybData] = useState<KybApplicationDto | null>(null);
  const [loadingKyb, setLoadingKyb] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Form Fields State (kèm thông tin tệp thật)
  const [businessLicenseUrl, setBusinessLicenseUrl] = useState('');
  const [businessLicenseFileName, setBusinessLicenseFileName] = useState('');
  const [businessLicenseFileSize, setBusinessLicenseFileSize] = useState('');

  const [sitePhotos, setSitePhotos] = useState<
    Array<{ url: string; fileName?: string; fileSize?: string }>
  >([]);
  const [photoLatitude, setPhotoLatitude] = useState<number | null>(null);
  const [photoLongitude, setPhotoLongitude] = useState<number | null>(null);

  const [fireSafetyCertificateUrl, setFireSafetyCertificateUrl] = useState('');
  const [fireSafetyFileName, setFireSafetyFileName] = useState('');
  const [fireSafetyFileSize, setFireSafetyFileSize] = useState('');

  const [fieldSurveyAtUtc, setFieldSurveyAtUtc] = useState('');
  const [fieldSurveyNote, setFieldSurveyNote] = useState('');

  // Q7: giấy tờ đã nộp khi đăng ký đối tác. undefined = đang tải, null = không có hồ sơ đối tác.
  const [partnerDocs, setPartnerDocs] = useState<OwnerPartnerDocumentsDto | null | undefined>(undefined);
  // 'partner' = dùng ĐKKD hồ sơ đối tác, 'upload' = tải bản mới, null = tự chọn (dùng hồ sơ đối tác nếu có và chưa tải gì).
  const [licenseChoice, setLicenseChoice] = useState<'partner' | 'upload' | null>(null);
  // Bảng giá của bãi (Q9 bước 3, Q3). null = chưa tải / lỗi tải.
  const [rateCards, setRateCards] = useState<RateCardDetailDto[] | null>(null);
  // Bãi đã tải xong bảng giá (kể cả lỗi) – cần trước khi chọn bước làm tiếp.
  const [rateCardsLot, setRateCardsLot] = useState<number | null>(null);
  // ?step= khi quay lại từ trang khác (trình thiết kế sơ đồ, nút Back của trình duyệt).
  const requestedStep = useRef(Number(searchParams.get('step')) || 0);
  const [resumedLot, setResumedLot] = useState<number | null>(null);
  const [isRateCardModalOpen, setIsRateCardModalOpen] = useState(false);

  useEffect(() => {
    ownerKybApi.getPartnerDocuments().then(setPartnerDocs, () => setPartnerDocs(null));
  }, []);

  const loadRateCards = useCallback((lotId: number) => {
    setRateCards(null);
    setRateCardsLot(null);
    ownerPricingApi
      .getRateCardsByLot(lotId)
      .then(setRateCards, () => setRateCards(null))
      .finally(() => setRateCardsLot(lotId));
  }, []);

  // 1. Tải danh sách bãi đỗ khi mở trang
  const loadOwnerLots = useCallback(async (autoSelectId?: number) => {
    setLoadingLots(true);
    try {
      const data = await ownerLotsApi.getMyLots(ownerProfileId);
      setLots(data);
      if (data.length > 0) {
        const queryLotId = searchParams.get('lotId');
        const targetId = autoSelectId
          ? autoSelectId
          : queryLotId
            ? parseInt(queryLotId, 10)
            : data[0].id;
        setSelectedLotId(targetId);
      } else {
        setSelectedLotId(null);
      }
    } catch {
      // Lỗi tải danh sách bãi → hiển thị thông báo lỗi (KHÔNG fallback dữ liệu giả).
      setLots([]);
      setSelectedLotId(null);
      setActionMessage({
        type: 'error',
        text: 'Không tải được danh sách bãi đỗ từ hệ thống — vui lòng kiểm tra backend (Gateway :5000) đã chạy rồi bấm tải lại trang.',
      });
    } finally {
      setLoadingLots(false);
    }
  }, [ownerProfileId, searchParams]);

  useEffect(() => {
    void loadOwnerLots();
  }, [loadOwnerLots]);

  // Bãi đỗ xe đang được chọn
  const selectedLot = useMemo(
    () => lots.find((l) => l.id === selectedLotId) || null,
    [lots, selectedLotId]
  );

  // 2. Tải thông tin KYB khi thay đổi bãi đỗ
  const loadKybApplication = useCallback(async (lotId: number) => {
    setLoadingKyb(true);
    setActionMessage(null);
    try {
      const kyb = await ownerKybApi.getKybApplication(lotId, ownerProfileId);

      // Nhận diện dữ liệu mẫu code cứng từ database seeder để lọc bỏ, giúp người dùng tự tải file thật
      const isDummySeedUrl = (url?: string | null) => {
        if (!url) return false;
        return (
          url.includes('/uploads/kyb/giay-phep-kinh-doanh') ||
          url.includes('/uploads/kyb/chung-nhan-pccc') ||
          url.includes('/uploads/kyb/hien-truong')
        );
      };

      const hasDummySeed =
        isDummySeedUrl(kyb.businessLicenseUrl) ||
        isDummySeedUrl(kyb.fireSafetyCertificateUrl) ||
        (kyb.sitePhotoUrls || []).some(isDummySeedUrl);

      // Nếu bãi chứa dữ liệu mẫu từ seeder, đưa về trạng thái Draft để người dùng tự do thêm tệp thật từ máy tính
      const cleanStatus = hasDummySeed ? 'Draft' : kyb.status;
      const cleanBusinessLicense = isDummySeedUrl(kyb.businessLicenseUrl)
        ? ''
        : kyb.businessLicenseUrl || '';
      const cleanFireSafety = isDummySeedUrl(kyb.fireSafetyCertificateUrl)
        ? ''
        : kyb.fireSafetyCertificateUrl || '';
      const cleanSitePhotos = (kyb.sitePhotoUrls || []).filter(
        (u) => !isDummySeedUrl(u)
      );

      setKybData({
        ...kyb,
        status: cleanStatus,
        businessLicenseUrl: cleanBusinessLicense || null,
        fireSafetyCertificateUrl: cleanFireSafety || null,
        sitePhotoUrls: cleanSitePhotos,
      });

      setBusinessLicenseUrl(cleanBusinessLicense);
      setBusinessLicenseFileName(
        cleanBusinessLicense ? cleanBusinessLicense.split('/').pop() || '' : ''
      );
      setBusinessLicenseFileSize('');

      setSitePhotos(
        cleanSitePhotos.map((url, i) => ({
          url,
          fileName: url.split('/').pop() || `Ảnh hiện trường ${i + 1}`,
          fileSize: '',
        }))
      );

      setPhotoLatitude(kyb.photoLatitude ?? null);
      setPhotoLongitude(kyb.photoLongitude ?? null);
      setFireSafetyCertificateUrl(cleanFireSafety);
      setFireSafetyFileName(
        cleanFireSafety ? cleanFireSafety.split('/').pop() || '' : ''
      );
      setFireSafetyFileSize('');

      setFieldSurveyAtUtc(
        kyb.fieldSurveyAtUtc
          ? toLocalDateTimeInput(kyb.fieldSurveyAtUtc)
          : ''
      );
      setFieldSurveyNote(kyb.fieldSurveyNote || '');
      setLicenseChoice(kyb.businessLicenseFromPartner ? 'partner' : cleanBusinessLicense ? 'upload' : null);
    } catch {
      // Fallback draft nếu bãi mới chưa có hồ sơ
      const initialDraft: KybApplicationDto = {
        id: 0,
        parkingLotId: lotId,
        status: 'Draft',
        businessLicenseUrl: null,
        sitePhotoUrls: [],
        photoLatitude: null,
        photoLongitude: null,
        fireSafetyCertificateUrl: null,
        fieldSurveyRequired: (selectedLot?.totalSlots || 0) > 50,
        fieldSurveyAtUtc: null,
        fieldSurveyNote: null,
        submittedAtUtc: null,
        reviewedAtUtc: null,
        rejectReason: null,
      };
      setKybData(initialDraft);
      setBusinessLicenseUrl('');
      setBusinessLicenseFileName('');
      setBusinessLicenseFileSize('');
      setSitePhotos([]);
      setPhotoLatitude(null);
      setPhotoLongitude(null);
      setFireSafetyCertificateUrl('');
      setFireSafetyFileName('');
      setFireSafetyFileSize('');
      setFieldSurveyAtUtc('');
      setFieldSurveyNote('');
      setLicenseChoice(null);
    } finally {
      setLoadingKyb(false);
    }
  }, [ownerProfileId, selectedLot?.totalSlots]);

  // Chế độ chỉnh sửa / chủ động tải tệp mới (ngay cả khi bãi đã có dữ liệu mẫu hoặc đã Approved)
  const [isEditMode, setIsEditMode] = useState(false);

  useEffect(() => {
    if (selectedLotId) {
      setCompletedSteps([]);
      setCurrentStep(1);
      setIsEditMode(false);
      setResumedLot(null);
      void loadKybApplication(selectedLotId);
      loadRateCards(selectedLotId);
    }
  }, [selectedLotId, loadKybApplication, loadRateCards]);

  // Địa chỉ trang giữ bãi + bước đang làm, để quay lại đúng chỗ.
  useEffect(() => {
    if (!selectedLotId) return;
    const lotId = String(selectedLotId);
    if (resumedLot !== selectedLotId) {
      if (searchParams.get('lotId') !== lotId) setSearchParams({ lotId });
    } else if (searchParams.get('lotId') !== lotId || searchParams.get('step') !== String(currentStep)) {
      setSearchParams({ lotId, step: String(currentStep) }, { replace: true });
    }
  }, [selectedLotId, resumedLot, currentStep, searchParams, setSearchParams]);

  // Trạng thái khóa của hồ sơ (mở khóa khi người dùng bật chế độ chỉnh sửa)
  const isLocked = useMemo(() => {
    if (isEditMode) return false;
    if (!kybData) return false;
    return (
      kybData.status === 'Submitted' ||
      kybData.status === 'UnderReview' ||
      kybData.status === 'Approved'
    );
  }, [kybData, isEditMode]);

  // Trạng thái hiệu lực hiện tại áp dụng cho các huy hiệu tài liệu
  const currentEffectiveStatus = useMemo(() => {
    if (isEditMode) return 'Draft';
    return kybData?.status || 'Draft';
  }, [isEditMode, kybData?.status]);

  // Xóa tài liệu mẫu code cứng để người dùng tự chọn tệp từ máy tính
  const handleClearMockData = () => {
    setBusinessLicenseUrl('');
    setBusinessLicenseFileName('');
    setBusinessLicenseFileSize('');
    setSitePhotos([]);
    setFireSafetyCertificateUrl('');
    setFireSafetyFileName('');
    setFireSafetyFileSize('');
    setIsEditMode(true);
    setCurrentStep(1);
    setActionMessage({
      type: 'success',
      text: 'Đã xóa toàn bộ tài liệu mẫu! Giờ bạn có thể tự chọn tệp tài liệu thực tế từ máy tính ở từng bước bên dưới.',
    });
  };

  // Đang ở chế độ nộp lại sau khi bị từ chối / cần bổ sung
  const isResubmitMode = useMemo(() => {
    if (!kybData) return false;
    return (
      kybData.status === 'Rejected' || kybData.status === 'NeedsMoreInfo'
    );
  }, [kybData]);

  // Danh sách các bước đã hoàn thành do người dùng bấm nút Next chuyển qua
  const [completedSteps, setCompletedSteps] = useState<number[]>([]);

  // Tọa độ thật của bãi đang chọn (US-054) – cùng mốc BE dùng khi nộp hồ sơ. Chưa có bãi / chưa có tọa độ → null.
  const lotCoordinates = useMemo(() => lotReferenceCoordinates(selectedLot), [selectedLot]);

  const partnerHasLicense = hasPartnerBusinessLicense(partnerDocs);
  const usePartnerLicense =
    (licenseChoice ?? (partnerHasLicense && !businessLicenseUrl.trim() ? 'partner' : 'upload')) === 'partner';
  const reusedPartnerDocs = reusablePartnerDocuments(partnerDocs, selectedLot?.address ?? '');
  const isLargeLot = (selectedLot?.totalSlots || 0) > 50;
  const wizardState: KybWizardState = {
    usePartnerLicense,
    businessLicenseUrl,
    fireSafetyCertificateUrl,
    sitePhotoCount: sitePhotos.length,
    rateCards,
    isLargeLot,
    fieldSurveyAt: fieldSurveyAtUtc,
  };
  const kybLoaded = !loadingKyb && kybData !== null && kybData.parkingLotId === selectedLotId;
  const editable = kybLoaded && ['Draft', 'NeedsMoreInfo', 'Rejected'].includes(kybData.status);

  // Mở lại hồ sơ nháp: vào thẳng bước còn dang dở (hoặc bước được yêu cầu nếu các bước trước đã đủ).
  useEffect(() => {
    if (!kybLoaded || partnerDocs === undefined || rateCardsLot !== selectedLotId || resumedLot === selectedLotId) return;
    setResumedLot(selectedLotId);
    const wanted = requestedStep.current;
    requestedStep.current = 0;
    if (!editable || (kybData.status !== 'Draft' && !wanted)) return;
    const firstOpen = firstKybError(wizardState)?.step ?? 4;
    setCompletedSteps(Array.from({ length: firstOpen - 1 }, (_, i) => i + 1));
    setCurrentStep(wanted ? Math.min(Math.max(wanted, 1), firstOpen) : firstOpen);
  });

  // Tệp và dữ liệu đã nhập được lưu nháp ngay, rời trang không mất.
  const draft = {
    license: businessLicenseUrl.trim(),
    licenseChoice,
    photos: sitePhotos.map((p) => p.url),
    latitude: photoLatitude,
    longitude: photoLongitude,
    fire: fireSafetyCertificateUrl.trim(),
    surveyAt: fieldSurveyAtUtc,
    note: fieldSurveyNote.trim(),
  };
  const autosave = useDraftAutosave({
    scope: selectedLotId,
    value: draft,
    loaded: kybLoaded,
    enabled: editable && !busyAction,
    save: async (current, saved) => {
      // Server giữ nguyên trường gửi null; chuỗi / mảng rỗng mới là xóa.
      const text = (now: string, before: string) => now || (before ? '' : null);
      const updated = await ownerKybApi.saveDraft(selectedLotId!, {
        ownerProfileId,
        businessLicenseUrl: usePartnerLicense ? null : text(current.license, saved.license),
        usePartnerBusinessLicense: partnerDocs === undefined ? null : usePartnerLicense,
        sitePhotoUrls: current.photos.length > 0 ? current.photos : saved.photos.length > 0 ? [] : null,
        photoLatitude: current.latitude,
        photoLongitude: current.longitude,
        fireSafetyCertificateUrl: text(current.fire, saved.fire),
        fieldSurveyAtUtc: current.surveyAt ? new Date(current.surveyAt).toISOString() : null,
        fieldSurveyNote: text(current.note, saved.note),
      });
      setKybData(updated);
    },
  });
  const usableRateCard =
    rateCards?.find((r) => rateCardPhase(r) === 'current') ?? rateCards?.find((r) => rateCardPhase(r) === 'scheduled') ?? null;


  // Xử lý Lưu Nháp (PUT /draft)
  const handleSaveDraft = async () => {
    if (!selectedLotId || busyAction) return;
    setBusyAction(true);
    setActionMessage(null);

    try {
      const payload: SaveKybDraftRequest = {
        ownerProfileId,
        businessLicenseUrl: usePartnerLicense ? null : businessLicenseUrl.trim() || null,
        usePartnerBusinessLicense: usePartnerLicense,
        sitePhotoUrls: sitePhotos.length > 0 ? sitePhotos.map((p) => p.url) : null,
        photoLatitude,
        photoLongitude,
        fireSafetyCertificateUrl: fireSafetyCertificateUrl.trim() || null,
        fieldSurveyAtUtc: fieldSurveyAtUtc
          ? new Date(fieldSurveyAtUtc).toISOString()
          : null,
        fieldSurveyNote: fieldSurveyNote.trim() || null,
      };

      const updated = await ownerKybApi.saveDraft(selectedLotId, payload);
      setKybData(updated);
      setActionMessage({
        type: 'success',
        text: 'Đã lưu bản nháp hồ sơ KYB thành công!',
      });
    } catch (err: unknown) {
      setActionMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể lưu nháp. Vui lòng thử lại.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  // Xử lý Nộp Hồ Sơ Chính Thức (POST /submit)
  const handleSubmitKyb = async () => {
    if (!selectedLotId || busyAction) return;
    setActionMessage(null);

    // Kiểm tra 4 bước (Giấy tờ / Hiện trường / Vận hành + bảng giá / Khảo sát) – cùng quy tắc BE + bắt có bảng giá (Q3).
    const missing = firstKybError(wizardState);
    if (missing) {
      setCurrentStep(missing.step);
      setActionMessage({ type: 'error', text: missing.message });
      return;
    }

    setBusyAction(true);
    try {
      const payload: SubmitKybApplicationRequest = {
        ownerProfileId,
        businessLicenseUrl: usePartnerLicense ? null : businessLicenseUrl.trim(),
        usePartnerBusinessLicense: usePartnerLicense,
        sitePhotoUrls: sitePhotos.map((p) => p.url),
        photoLatitude,
        photoLongitude,
        fireSafetyCertificateUrl: fireSafetyCertificateUrl.trim(),
        fieldSurveyAtUtc: fieldSurveyAtUtc
          ? new Date(fieldSurveyAtUtc).toISOString()
          : null,
        fieldSurveyNote: fieldSurveyNote.trim() || null,
      };

      // Lỗi từ ParkingService (thiếu giấy tờ, ảnh cách bãi > 500 m, chưa hẹn khảo sát, đã nộp/đã duyệt…) phải hiện cho chủ bãi:
      // trước đây lỗi bị nuốt và dựng hồ sơ "Submitted" giả nên chủ bãi tưởng đã nộp nhưng Admin › KYB Review không nhận được gì.
      const updatedKyb = await ownerKybApi.submit(selectedLotId, payload);

      setKybData(updatedKyb);
      setIsEditMode(false);
      setCompletedSteps([1, 2, 3, 4]);
      setActionMessage({
        type: 'success',
        text: 'Hồ sơ thẩm định KYB đã được gửi nộp thành công! Tất cả tài liệu đang ở trạng thái ⏳ Đang đợi kiểm tra.',
      });
    } catch (err: unknown) {
      setActionMessage({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Nộp hồ sơ thất bại. Vui lòng kiểm tra lại thông tin.',
      });
    } finally {
      setBusyAction(false);
    }
  };

  // Xử lý chuyển bước khi người dùng bấm nút "Tiếp tục Bước X" (Chỉ hoàn thành khi bấm nút)
  const handleNextStep = () => {
    setActionMessage(null);
    const step = currentStep as KybStep;
    const error = isLocked ? null : kybStepError(step, wizardState);
    if (error) {
      setActionMessage({ type: 'error', text: error });
      return;
    }
    setCompletedSteps((prev) => Array.from(new Set([...prev, step])));
    setCurrentStep(step + 1);
  };

  // Thêm ảnh hiện trường thực tế
  const handleAddSitePhoto = (url: string, name?: string, size?: string, uploaded?: UploadedDocumentInfo) => {
    if (!url.trim()) return;
    // Ảnh có vị trí trong EXIF: điền sẵn tọa độ đối chiếu nếu chủ bãi chưa nhập (vẫn sửa được).
    if (uploaded?.photoLatitude != null && uploaded.photoLongitude != null && photoLatitude === null) {
      setPhotoLatitude(uploaded.photoLatitude);
      setPhotoLongitude(uploaded.photoLongitude);
    }
    setSitePhotos((prev) => [
      ...prev,
      {
        url: url.trim(),
        fileName: name || `Ảnh hiện trường ${prev.length + 1}`,
        fileSize: size || '1.5 MB',
      },
    ]);
  };

  // Xóa ảnh hiện trường
  const handleRemoveSitePhoto = (index: number) => {
    setSitePhotos((prev) => prev.filter((_, i) => i !== index));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-8">
      {/* =====================================================================
          1. HEADER TRANG & BỘ CHỌN BÃI ĐỖ XE CHUẨN DRIVER
      ====================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200">
        <div className="flex flex-col gap-2 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 text-blue-800 w-fit text-xs font-bold tracking-wider uppercase">
            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse"></span>
            HỒ SƠ PHÁP LÝ & THẨM ĐỊNH • KYB VERIFICATION
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Thẩm định Cơ sở Bãi đỗ xe
          </h1>
          <p className="text-slate-500 text-sm leading-relaxed">
            Quy trình thẩm định 4 bước chuẩn hóa để kích hoạt bãi xe mở bán công khai trên sàn thương mại điện tử ParkMaster.
          </p>
        </div>

        {/* Hành động: Chọn bãi đỗ & Thêm bãi mới */}
        <div className="flex flex-wrap items-center gap-3">
          {lots.length > 0 && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs h-11">
              <span className="material-symbols-outlined text-[18px] text-blue-600">domain</span>
              <select
                disabled={loadingLots || busyAction}
                value={selectedLotId || ''}
                onChange={(e) => setSelectedLotId(parseInt(e.target.value, 10))}
                className="text-xs font-bold text-slate-800 bg-transparent border-none focus:outline-hidden cursor-pointer"
              >
                {lots.map((lot) => (
                  <option key={lot.id} value={lot.id}>
                    {lot.name} ({lot.totalSlots} chỗ)
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsRegisterModalOpen(true)}
            className="h-11 px-5 rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition-all shadow-sm font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Plus size={18} />
            <span>Thêm bãi xe mới</span>
          </button>
        </div>
      </div>

      {/* Thông báo kết quả thao tác */}
      {actionMessage && (
        <div
          className={`p-4 rounded-xl border text-sm flex items-center justify-between animate-in fade-in ${
            actionMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[20px]">
              {actionMessage.type === 'success' ? 'check_circle' : 'error'}
            </span>
            <span className="font-semibold">{actionMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-slate-400 hover:text-slate-700 text-xs cursor-pointer ml-3"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>
      )}

      {/* Trường hợp Chủ bãi chưa có bất kỳ bãi xe nào */}
      {lots.length === 0 && !loadingLots && (
        <div className="mt-8 rounded-3xl bg-white/90 border border-slate-200/90 p-10 text-center shadow-xs">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-4">
            <Building2 size={32} />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Bạn chưa đăng ký bãi đỗ xe nào
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto mt-2 leading-relaxed">
            Để nộp hồ sơ thẩm định pháp lý KYB, bước đầu tiên là khai báo thông tin cơ sở hạ tầng bãi đỗ xe mới gia nhập hệ thống.
          </p>
          <button
            type="button"
            onClick={() => setIsRegisterModalOpen(true)}
            className="mt-6 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/25 transition-all inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus size={16} />
            Khai báo Bãi đỗ xe đầu tiên
          </button>
        </div>
      )}

      {/* Khi đã có bãi đỗ xe được chọn */}
      {selectedLot && (
        <div className="mt-6 space-y-6">
          {kybData && <OwnerSurveyStatus kyb={kybData} />}

          {/* Banner Trạng thái Hồ sơ */}
          <KybStatusBanner
            status={currentEffectiveStatus}
            submittedAtUtc={kybData?.submittedAtUtc}
            reviewedAtUtc={kybData?.reviewedAtUtc}
            rejectReason={kybData?.rejectReason}
            canResubmit={isResubmitMode}
            isEditMode={isEditMode}
            onEditClick={() => {
              setIsEditMode((prev) => !prev);
              setActionMessage({
                type: 'success',
                text: !isEditMode
                  ? 'Đã mở khóa form! Bạn có thể thay đổi hoặc tự tải lên tài liệu mới ở từng bước bên dưới.'
                  : 'Đã đóng chế độ chỉnh sửa.',
              });
            }}
            onResetToDraftClick={handleClearMockData}
            onResubmitClick={() => {
              setCurrentStep(1);
              setIsEditMode(true);
              setActionMessage({
                type: 'success',
                text: 'Đã mở khóa form. Bạn có thể cập nhật thông tin và nộp lại hồ sơ.',
              });
            }}
          />

          {/* Stepper Thanh Tiến Trình 4 Bước */}
          <KybStepIndicator
            currentStep={currentStep}
            completedSteps={completedSteps}
            isLargeLot={(selectedLot?.totalSlots || 0) > 50}
            onSelectStep={setCurrentStep}
            disabled={loadingKyb || busyAction}
          />

          {/* Khung Nội Dung Từng Bước */}
          <div className="rounded-3xl bg-white/85 backdrop-blur-xl border border-slate-200/90 p-6 sm:p-8 shadow-xs">
            {/* =====================================================================
                BƯỚC 1: GIẤY TỜ (ĐKKD – dùng lại hồ sơ đối tác nếu có – và PCCC)
            ====================================================================== */}
            {currentStep === 1 && (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase text-blue-700 tracking-wider">
                      Bước 1 trên 4
                    </span>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">Giấy tờ pháp lý</h2>
                    <p className="text-xs text-slate-500">
                      Giấy phép ĐKKD của doanh nghiệp và chứng nhận an toàn PCCC của bãi.
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    Mục bắt buộc
                  </span>
                </div>

                {partnerDocs && reusedPartnerDocs.length > 0 && (
                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <strong className="block text-sm text-emerald-900">
                          Đã nộp khi đăng ký đối tác {partnerDocs.applicationCode} (
                          {new Date(partnerDocs.submittedAtUtc).toLocaleDateString('vi-VN')})
                        </strong>
                        <span className="text-xs text-emerald-800">
                          Không cần nộp lại – Admin xem trực tiếp các giấy tờ này khi thẩm định.
                        </span>
                      </div>
                      {partnerHasLicense && !isLocked && (
                        <button
                          type="button"
                          onClick={() => setLicenseChoice(usePartnerLicense ? 'upload' : 'partner')}
                          className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                        >
                          {usePartnerLicense ? 'Thay ĐKKD bằng bản mới' : 'Dùng lại ĐKKD đã nộp'}
                        </button>
                      )}
                    </div>
                    <ul className="space-y-1.5">
                      {reusedPartnerDocs.map((d) => (
                        <li key={d.id} className="flex items-center justify-between gap-3 text-xs text-slate-700">
                          <span>
                            <strong>{PARTNER_DOCUMENT_LABELS[d.documentType] ?? d.documentType}</strong> · {d.originalFileName}
                            {d.documentType === 'BusinessLicense' && !usePartnerLicense && (
                              <span className="ml-1 text-amber-700">(đang thay bằng bản mới)</span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              openAuthorizedFile(ownerKybApi.partnerDocumentFileUrl(d.id)).catch(() =>
                                setActionMessage({ type: 'error', text: 'Không mở được giấy tờ – thử tải lại trang.' })
                              )
                            }
                            className="inline-flex items-center gap-1 font-bold text-blue-700 hover:underline cursor-pointer shrink-0"
                          >
                            Xem <ExternalLink size={12} />
                          </button>
                        </li>
                      ))}
                    </ul>
                    {!reusedPartnerDocs.some((d) => d.documentType === 'LotLegalProof') && (
                      <p className="text-[11px] text-slate-500">
                        Pháp lý mặt bằng đã nộp chỉ áp dụng cho bãi ở địa chỉ “{partnerDocs.primaryLotAddress}” – bãi này khác địa chỉ.
                      </p>
                    )}
                  </div>
                )}

                {!usePartnerLicense && (
                  <DocumentUploadCard
                    label="Giấy chứng nhận ĐKKD / Đăng ký Hộ kinh doanh"
                    description="Bản chụp rõ nét hoặc file scan PDF Giấy phép đăng ký kinh doanh còn hiệu lực."
                    value={businessLicenseUrl}
                    fileName={businessLicenseFileName}
                    fileSize={businessLicenseFileSize}
                    onChange={(url, name, size) => {
                      setBusinessLicenseUrl(url);
                      setBusinessLicenseFileName(name || '');
                      setBusinessLicenseFileSize(size || '');
                      setLicenseChoice('upload');
                    }}
                    documentType="BusinessLicense"
                    required
                    disabled={isLocked}
                    kybStatus={currentEffectiveStatus}
                    lotId={selectedLotId || 0}
                  />
                )}

                <DocumentUploadCard
                  label="Văn bản / Giấy chứng nhận đủ điều kiện an toàn PCCC"
                  description="Biên bản kiểm tra hoặc chứng chỉ an toàn PCCC do cơ quan chức năng cấp."
                  value={fireSafetyCertificateUrl}
                  fileName={fireSafetyFileName}
                  fileSize={fireSafetyFileSize}
                  onChange={(url, name, size) => {
                    setFireSafetyCertificateUrl(url);
                    setFireSafetyFileName(name || '');
                    setFireSafetyFileSize(size || '');
                  }}
                  documentType="FireSafetyCertificate"
                  required
                  disabled={isLocked}
                  kybStatus={currentEffectiveStatus}
                  lotId={selectedLotId || 0}
                />

                <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 text-xs text-slate-600 flex items-start gap-3">
                  <FileCheck2 size={18} className="text-blue-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-slate-800 block mb-0.5">Tiêu chuẩn kiểm duyệt:</strong>
                    Tên doanh nghiệp / Hộ kinh doanh trùng thông tin chủ bãi, bản scan không mờ, không mất góc. Giấy chứng nhận PCCC
                    còn hạn tối thiểu <strong>30 ngày</strong> tính đến lúc nộp.
                  </div>
                </div>
              </div>
            )}

            {/* =====================================================================
                BƯỚC 2: HIỆN TRƯỜNG & GPS
            ====================================================================== */}
            {currentStep === 2 && (
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase text-blue-700 tracking-wider">
                      Bước 2 trên 4
                    </span>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      Ảnh chụp Hiện trường & Đối chiếu Tọa độ GPS
                    </h2>
                    <p className="text-xs text-slate-500">
                      Bảo đảm bãi xe có mặt bằng thực tế thông qua xác minh khoảng cách Haversine &le; 500m.
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    Tối thiểu 1 ảnh
                  </span>
                </div>

                {/* Danh sách ảnh hiện trường đã thêm */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-slate-800">
                      Bộ sưu tập ảnh hiện trường ({sitePhotos.length} ảnh)
                    </label>
                    <DocumentStatusBadge
                      kybStatus={currentEffectiveStatus}
                      hasFile={sitePhotos.length > 0}
                    />
                  </div>

                  {sitePhotos.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                      {sitePhotos.map((photo, idx) => (
                        <div
                          key={idx}
                          className="relative rounded-2xl overflow-hidden border border-slate-200 group bg-slate-900 shadow-2xs"
                        >
                          <SitePhotoThumb url={photo.url} alt={`Hiện trường ${idx + 1}`} />
                          {!isLocked && (
                            <button
                              type="button"
                              onClick={() => handleRemoveSitePhoto(idx)}
                              className="absolute top-2 right-2 p-1.5 rounded-lg bg-rose-600/90 text-white hover:bg-rose-700 transition-colors shadow-xs cursor-pointer z-10"
                              title="Xóa ảnh này"
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                          <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between z-10">
                            <span className="px-2 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono truncate max-w-[130px]">
                              {photo.fileName || `Ảnh #${idx + 1}`}
                            </span>
                            {photo.fileSize && (
                              <span className="px-1.5 py-0.5 rounded bg-black/75 text-slate-300 text-[9px] font-mono">
                                {photo.fileSize}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 mb-4">
                      Chưa có ảnh hiện trường nào. Vui lòng chọn tệp từ máy tính bên dưới.
                    </div>
                  )}

                  {/* Form thêm ảnh hiện trường mới */}
                  {!isLocked && (
                    <DocumentUploadCard
                      label="Thêm ảnh chụp hiện trường thực tế"
                      description="Ảnh chụp rõ biển hiệu, cổng ra vào và khuôn viên đỗ xe."
                      value=""
                      onChange={handleAddSitePhoto}
                      documentType="SitePhoto"
                      disabled={isLocked}
                      kybStatus={currentEffectiveStatus}
                      lotId={selectedLotId || 0}
                    />
                  )}
                </div>

                {/* Tọa độ GPS & Kiểm tra khoảng cách Haversine */}
                <GpsCoordinateChecker
                  photoLat={photoLatitude}
                  photoLng={photoLongitude}
                  lotLat={lotCoordinates?.latitude ?? null}
                  lotLng={lotCoordinates?.longitude ?? null}
                  onChange={(lat, lng) => {
                    setPhotoLatitude(lat);
                    setPhotoLongitude(lng);
                  }}
                  disabled={isLocked}
                />
              </div>
            )}

            {/* =====================================================================
                BƯỚC 3: VẬN HÀNH – SƠ ĐỒ BÃI + BẢNG GIÁ (Q9, mục 12)
            ====================================================================== */}
            {currentStep === 3 && (
              <div className="space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase text-blue-700 tracking-wider">
                      Bước 3 trên 4
                    </span>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">Vận hành & bảng giá</h2>
                    <p className="text-xs text-slate-500">
                      Sơ đồ ô đỗ và bảng giá – Admin cần cả hai để duyệt và mở bãi cho tài xế đặt chỗ.
                    </p>
                  </div>
                  <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                    Bảng giá bắt buộc
                  </span>
                </div>

                <div className="rounded-2xl border border-slate-200 p-5 bg-white flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <LayoutGrid size={20} className="text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-sm text-slate-900">Sơ đồ bãi · {selectedLot.totalSlots} chỗ đã khai</strong>
                      <span className="text-xs text-slate-500">
                        {selectedLot.status === 'Active'
                          ? 'Bãi đã hoạt động.'
                          : 'Bãi cần sơ đồ với ít nhất một ô đỗ đang hoạt động thì mới được duyệt. Admin có thể vẽ giúp khi thẩm định.'}
                      </span>
                    </div>
                  </div>
                  <Link to={`/owner/lots/${selectedLot.id}/layout?from=kyb`} className="text-xs font-bold text-blue-700 hover:underline">
                    Thiết kế sơ đồ bãi →
                  </Link>
                </div>

                <div className="rounded-2xl border border-slate-200 p-5 bg-white flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <DollarSign size={20} className="text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-sm text-slate-900">Bảng giá</strong>
                      <span className="text-xs text-slate-500">
                        {rateCards === null
                          ? 'Đang tải bảng giá…'
                          : usableRateCard
                            ? rateCardPhase(usableRateCard) === 'current'
                              ? `“${usableRateCard.name}” đang hiệu lực.`
                              : `“${usableRateCard.name}” sắp áp dụng từ ${new Date(usableRateCard.effectiveFromUtc).toLocaleDateString('vi-VN')} – Admin chỉ duyệt được khi bảng giá đã hiệu lực.`
                            : 'Chưa có bảng giá. Bảng giá đầu tiên có thể áp dụng ngay.'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {usableRateCard && (
                      <Link to="/owner/pricing" className="text-xs font-bold text-slate-600 hover:underline">
                        Xem chi tiết
                      </Link>
                    )}
                    {!usableRateCard && rateCards !== null && (
                      <button
                        type="button"
                        onClick={() => setIsRateCardModalOpen(true)}
                        className="h-9 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
                      >
                        Lập bảng giá
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* =====================================================================
                BƯỚC 4: KHẢO SÁT THỰC ĐỊA TẠI HIỆN TRƯỜNG
            ====================================================================== */}
            {currentStep === 4 && (
              <div className="space-y-6">
                <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase text-blue-700 tracking-wider">
                      Bước 4 trên 4
                    </span>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      Khảo sát & nộp hồ sơ
                    </h2>
                    <p className="text-xs text-slate-500">
                      Quy chuẩn thẩm định theo quy mô bãi đỗ xe: Bãi &gt; 50 chỗ bắt buộc khảo sát tại chỗ.
                    </p>
                  </div>
                  <span
                    className={`text-xs font-bold px-3 py-1 rounded-full border ${
                      (selectedLot?.totalSlots || 0) > 50
                        ? 'bg-amber-100 text-amber-800 border-amber-200'
                        : 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    }`}
                  >
                    {(selectedLot?.totalSlots || 0) > 50
                      ? '⚡ Bãi lớn (> 50 chỗ) – Bắt buộc khảo sát'
                      : '✓ Bãi ≤ 50 chỗ – Thẩm định Online'}
                  </span>
                </div>

                {/* Thông tin quy mô bãi */}
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-slate-500">Quy mô cơ sở:</div>
                    <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                      {selectedLot.name} · {selectedLot.totalSlots} ô đỗ
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">Hình thức thẩm định:</div>
                    <div className="text-xs font-bold text-blue-700 mt-0.5">
                      {(selectedLot?.totalSlots || 0) > 50
                        ? 'Đoàn kiểm tra đến thực địa'
                        : 'Xét duyệt hồ sơ trực tuyến'}
                    </div>
                  </div>
                </div>

                {/* Tóm tắt 3 bước trước – bấm để quay lại bước còn thiếu */}
                <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {([1, 2, 3] as const).map((step) => {
                    const error = kybStepError(step, wizardState);
                    const label = step === 1 ? 'Giấy tờ' : step === 2 ? `Hiện trường · ${sitePhotos.length} ảnh` : 'Vận hành & bảng giá';
                    return (
                      <li key={step}>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(step)}
                          className={`w-full text-left rounded-xl border p-3 text-xs cursor-pointer ${error ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'}`}
                        >
                          <strong className="block">{error ? '✗' : '✓'} {label}</strong>
                          {error && <span>{error.replace(/^Bước \d: /, '')}</span>}
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {/* Lịch hẹn khảo sát */}
                <div className="rounded-2xl border border-slate-200 p-5 bg-white space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                      <Calendar size={15} className="text-blue-600" />
                      Lịch hẹn mong muốn đón đoàn khảo sát{' '}
                      {(selectedLot?.totalSlots || 0) > 50 && (
                        <span className="text-rose-600">*</span>
                      )}
                    </label>
                    <input
                      type="datetime-local"
                      disabled={isLocked}
                      value={fieldSurveyAtUtc}
                      onChange={(e) => setFieldSurveyAtUtc(e.target.value)}
                      className="w-full sm:w-80 px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-hidden focus:border-blue-600"
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Vui lòng chọn thời gian làm việc hành chính trong tương lai.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Ghi chú / Hướng dẫn đón tiếp đoàn khảo sát
                    </label>
                    <textarea
                      rows={3}
                      disabled={isLocked}
                      value={fieldSurveyNote}
                      onChange={(e) => setFieldSurveyNote(e.target.value)}
                      placeholder="VD: Liên hệ anh Hùng (Trưởng ban quản lý tòa nhà) theo SĐT 0901xxxxxx khi đoàn đến nơi..."
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-blue-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* =====================================================================
                THANH TÁC VỤ ĐIỀU HƯỚNG & HÀNH ĐỘNG CHÂN FORM
            ====================================================================== */}
            <div className="mt-8 pt-6 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              {/* Nút lùi bước */}
              <div>
                {currentStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setCurrentStep((s) => Math.max(1, s - 1))}
                    className="min-w-[180px] h-11 px-5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                  >
                    <ArrowLeft size={14} />
                    <span>Quay lại Bước {currentStep - 1}</span>
                  </button>
                )}
              </div>

              {autosave.error && (
                <p role="alert" className="text-xs font-semibold text-rose-700">
                  Chưa tự lưu được nháp: {autosave.error}
                </p>
              )}

              {/* Nhóm nút hành động chính */}
              <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap justify-end">
                {/* Nút Lưu nháp (chỉ khi form chưa bị khóa) */}
                {!isLocked && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={handleSaveDraft}
                    className="min-w-[180px] h-11 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 shadow-xs"
                  >
                    <Save size={14} />
                    <span>{busyAction ? 'Đang lưu…' : 'Lưu bản nháp'}</span>
                  </button>
                )}

                {/* Nút chuyển bước tiếp theo */}
                {currentStep < 4 ? (
                  <button
                    type="button"
                    onClick={handleNextStep}
                    className="min-w-[180px] h-11 px-5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Tiếp tục Bước {currentStep + 1}</span>
                    <ArrowRight size={14} />
                  </button>
                ) : (
                  /* Nút Nộp hồ sơ (hoặc Nộp lại) */
                  !isLocked ? (
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={handleSubmitKyb}
                      className="min-w-[210px] h-11 px-6 rounded-xl bg-gradient-to-r from-blue-600 to-blue-600 hover:from-blue-700 hover:to-blue-700 text-white text-xs font-bold shadow-lg shadow-blue-600/25 active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {isResubmitMode || isEditMode ? (
                        <>
                          <RotateCcw size={15} />
                          <span>{busyAction ? 'Đang gửi lại…' : 'Cập nhật & Nộp Hồ sơ'}</span>
                        </>
                      ) : (
                        <>
                          <Send size={15} />
                          <span>{busyAction ? 'Đang nộp…' : 'Nộp Hồ Sơ Thẩm Định'}</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditMode(true);
                        setCurrentStep(1);
                        setActionMessage({
                          type: 'success',
                          text: 'Đã mở khóa! Bạn có thể chỉnh sửa và tự thêm tệp từ Bước 1.',
                        });
                      }}
                      className="min-w-[210px] h-11 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md shadow-blue-600/20 active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw size={14} />
                      <span>Chỉnh sửa / Cập nhật</span>
                    </button>
                  )
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedLotId && (
        <RateCardModal
          isOpen={isRateCardModalOpen}
          onClose={() => setIsRateCardModalOpen(false)}
          parkingLotId={selectedLotId}
          ownerProfileId={ownerProfileId}
          canStartNow={neverPriced(rateCards ?? [])}
          onSuccess={() => {
            setIsRateCardModalOpen(false);
            loadRateCards(selectedLotId);
            setActionMessage({ type: 'success', text: 'Đã lập bảng giá cho bãi. Tiếp tục bước Khảo sát & nộp.' });
          }}
        />
      )}

      {/* Modal Đăng Ký Bãi Đỗ Xe Mới */}
      <RegisterLotModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        ownerProfileId={ownerProfileId}
        isFirstLot={lots.length === 0}
        onSuccess={(newLotId, lotName) => {
          loadOwnerLots(newLotId);
          setActionMessage({
            type: 'success',
            text: `Đã đăng ký cơ sở bãi đỗ "${lotName}" thành công! Vui lòng nộp hồ sơ KYB bên dưới.`,
          });
        }}
      />
    </div>
  );
};
