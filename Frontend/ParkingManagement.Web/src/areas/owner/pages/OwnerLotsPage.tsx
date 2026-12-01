import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Activity,
  Building2,
  Plus,
  Layers,
  Sparkles,
  RefreshCw,
  FolderTree,
  Sliders,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useAppSelector } from '@/store';
import { ownerLotsApi } from '@/api/ownerLotsApi';
import { ownerStructureApi } from '@/api/ownerStructureApi';
import { ownerCapacityApi } from '@/api/ownerCapacityApi';
import { ownerLotDetailsApi } from '@/api/ownerLotDetailsApi';
import type { OwnerParkingLotItemDto } from '@/types/ownerKyb';
import type { LotOperationalStatusDto } from '@/types/parking';
import type {
  ZoneDto,
  FloorDto,
  CreateZoneRequest,
  UpdateZoneRequest,
  CreateFloorRequest,
  UpdateFloorRequest,
  ParkingLotHierarchyDto,
} from '@/types/ownerStructure';
import type {
  LotCapacityConfigDto,
  UpdateLotCapacityConfigRequest,
} from '@/types/ownerCapacity';
import type {
  LotOperatingHoursWeeklyDto,
  UpdateLotOperatingHourItemRequest,
  AmenityCatalogItemDto,
  LotAmenityDto,
  LotAmenityInputDto,
  LotAttributesDto,
  UpdateLotAttributesRequest,
} from '@/types/ownerLotDetails';
import { ZoneCard } from '../components/structure/ZoneCard';
import { ZoneModal } from '../components/structure/ZoneModal';
import { FloorTable } from '../components/structure/FloorTable';
import { FloorModal } from '../components/structure/FloorModal';
import { DeleteConfirmModal } from '../components/structure/DeleteConfirmModal';
import { FloorLayoutVersionsModal } from '../components/structure/FloorLayoutVersionsModal';
import { FloorSlotsDrawer } from '../components/structure/FloorSlotsDrawer';
import { QuickClosureModal } from '../components/structure/QuickClosureModal';
import { RegisterLotModal } from '../components/RegisterLotModal';
import { PinMap } from '@/components/PinMap';
import { CapacitySummaryCards } from '../components/capacity/CapacitySummaryCards';
import { EmergencyStopAlert } from '../components/capacity/EmergencyStopAlert';
import { CapacityConfigSection } from '../components/capacity/CapacityConfigSection';
import { OperationsPanel } from '../components/operations/OperationsPanel';
import { WeeklyScheduleEditor } from '../components/operating/WeeklyScheduleEditor';
import { AmenitiesSelector } from '../components/operating/AmenitiesSelector';
import { LotAttributesEditor } from '../components/operating/LotAttributesEditor';

export const OwnerLotsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAppSelector((s) => s.auth);
  // OwnerProfile.Id của chủ bãi đang đăng nhập (KHÔNG phải User.Id); 0 = tài khoản không có hồ sơ chủ bãi → API trả lỗi thay vì đọc nhầm tenant khác.
  const ownerProfileId = user?.ownerProfileId ?? 0;

  // Danh sách bãi đỗ
  const [lots, setLots] = useState<OwnerParkingLotItemDto[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const [loadingLots, setLoadingLots] = useState(true);
  const [lotsError, setLotsError] = useState<string | null>(null);
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);

  // Tab điều hướng: 'structure' (US-058) | 'capacity' (UI-26) | 'operations' (US-067/068/069) | 'operating' (US-062) | 'amenities' (US-064)
  const [activeTab, setActiveTab] = useState<'structure' | 'capacity' | 'operations' | 'operating' | 'amenities'>(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'capacity') return 'capacity';
    if (tabParam === 'operations') return 'operations';
    if (tabParam === 'operating' || tabParam === 'schedule') return 'operating';
    if (tabParam === 'amenities') return 'amenities';
    return 'structure';
  });

  // Cấu hình Sức chứa & Vùng đệm vãng lai (UI-26)
  const [capacityConfig, setCapacityConfig] = useState<LotCapacityConfigDto | null>(null);
  const [loadingCapacity, setLoadingCapacity] = useState(false);
  const [savingCapacity, setSavingCapacity] = useState(false);

  // Cấu hình Lịch hoạt động (US-062)
  const [operatingHours, setOperatingHours] = useState<LotOperatingHoursWeeklyDto | null>(null);
  const [loadingOperating, setLoadingOperating] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Cấu hình Tiện ích & Thuộc tính bãi (US-064)
  const [lotAmenities, setLotAmenities] = useState<LotAmenityDto[]>([]);
  const [amenitiesCatalog, setAmenitiesCatalog] = useState<AmenityCatalogItemDto[]>([]);
  const [lotAttributes, setLotAttributes] = useState<LotAttributesDto | null>(null);
  const [loadingAmenities, setLoadingAmenities] = useState(false);
  const [savingAmenities, setSavingAmenities] = useState(false);
  const [savingAttributes, setSavingAttributes] = useState(false);

  // Cấu trúc phân tầng
  const [zones, setZones] = useState<ZoneDto[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState<number | null>(null);
  const [floors, setFloors] = useState<FloorDto[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [loadingFloors, setLoadingFloors] = useState(false);

  // Hierarchy tổng quan (để đếm tổng số tầng của từng Zone)
  const [hierarchy, setHierarchy] = useState<ParkingLotHierarchyDto | null>(null);

  // Trạng thái Modals
  const [isZoneModalOpen, setIsZoneModalOpen] = useState(false);
  const [editingZone, setEditingZone] = useState<ZoneDto | null>(null);

  const [isFloorModalOpen, setIsFloorModalOpen] = useState(false);
  const [editingFloor, setEditingFloor] = useState<FloorDto | null>(null);

  // UI-20: Sơ đồ, Ô đỗ & Tạm đóng nhanh
  const [layoutModalFloor, setLayoutModalFloor] = useState<FloorDto | null>(null);
  const [slotsDrawerFloor, setSlotsDrawerFloor] = useState<FloorDto | null>(null);
  const [quickClosureTarget, setQuickClosureTarget] = useState<
    | { type: 'zone'; zone: ZoneDto }
    | { type: 'floor'; floor: FloorDto }
    | null
  >(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'zone' | 'floor';
    id: number;
    name: string;
  } | null>(null);

  // Thông báo phản hồi
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // 1. Tải danh sách bãi đỗ của chủ bãi – chỉ gọi API thật, KHÔNG dùng mock fallback
  const loadOwnerLots = useCallback(async (autoSelectId?: number) => {
    setLoadingLots(true);
    try {
      const data = await ownerLotsApi.getMyLots(ownerProfileId);
      setLots(data);
      setLotsError(null);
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
    } catch (err) {
      // Không fallback mock: hiển thị lỗi thật để chủ bãi biết ParkingService chưa sẵn sàng.
      setLots([]);
      setSelectedLotId(null);
      setLotsError(
        err instanceof Error
          ? err.message
          : 'Không tải được danh sách bãi đỗ từ ParkingService. Vui lòng kiểm tra backend.'
      );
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

  // Bãi đỗ đang chọn
  const selectedLot = useMemo(
    () => lots.find((l) => l.id === selectedLotId) || null,
    [lots, selectedLotId]
  );

  // ===== US-068: Heartbeat & Stale Data =====
  const [operationalStatus, setOperationalStatus] = useState<LotOperationalStatusDto | null>(null);
  const [heartbeatBusy, setHeartbeatBusy] = useState(false);

  const loadOperationalStatus = useCallback(async (lotId: number) => {
    try {
      const status = await ownerLotsApi.getOperationalStatus(lotId);
      setOperationalStatus(status);
    } catch (err) {
      // Không chặn trang – chỉ log; badge hiển thị "đang tải" khi chưa có dữ liệu.
      console.error('US-068: không tải được trạng thái độ tươi dữ liệu:', err);
      setOperationalStatus(null);
    }
  }, []);

  const handleSendHeartbeat = useCallback(async () => {
    if (!selectedLotId) return;
    setHeartbeatBusy(true);
    try {
      const result = await ownerLotsApi.sendHeartbeat(selectedLotId);
      const status = await ownerLotsApi.getOperationalStatus(selectedLotId);
      setOperationalStatus(status);
      setActionMessage({
        type: 'success',
        text: result.recovered
          ? 'US-068: Đã gửi heartbeat — bãi vừa THOÁT trạng thái stale, dữ liệu đáng tin trở lại.'
          : 'US-068: Đã gửi heartbeat — dữ liệu bãi được xác nhận còn tươi.',
      });
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'US-068: Không gửi được heartbeat tới ParkingService.',
      });
    } finally {
      setHeartbeatBusy(false);
    }
  }, [selectedLotId]);

  // US-068: tự làm mới trạng thái mỗi 30 giây (khớp LotHeartbeat:PollSeconds của backend)
  useEffect(() => {
    if (!selectedLotId) {
      setOperationalStatus(null);
      return;
    }
    void loadOperationalStatus(selectedLotId);
    const interval = setInterval(() => void loadOperationalStatus(selectedLotId), 30_000);
    return () => clearInterval(interval);
  }, [selectedLotId, loadOperationalStatus]);

  // 2. Tải danh sách Zones và Cây phân cấp khi thay đổi bãi đỗ
  const loadStructureData = useCallback(async (lotId: number) => {
    setLoadingZones(true);
    setActionMessage(null);
    try {
      const [zonesData, hierarchyData] = await Promise.allSettled([
        ownerStructureApi.getZones(lotId),
        ownerStructureApi.getHierarchy(lotId),
      ]);

      if (zonesData.status === 'fulfilled') {
        setZones(zonesData.value);
        if (zonesData.value.length > 0) {
          // Tự động chọn Zone đầu tiên nếu chưa chọn hoặc id cũ không còn
          setSelectedZoneId((prev) => {
            const exists = zonesData.value.some((z) => z.id === prev);
            return exists ? prev : zonesData.value[0].id;
          });
        } else {
          setSelectedZoneId(null);
          setFloors([]);
        }
      }

      if (hierarchyData.status === 'fulfilled') {
        setHierarchy(hierarchyData.value);
      }
    } catch {
      setActionMessage({
        type: 'error',
        text: 'Không thể tải cấu trúc bãi đỗ xe. Vui lòng thử lại.',
      });
    } finally {
      setLoadingZones(false);
    }
  }, []);

  // Tải cấu hình sức chứa
  const loadCapacityConfig = useCallback(
    async (lotId: number) => {
      setLoadingCapacity(true);
      try {
        const config = await ownerCapacityApi.getCapacityConfig(lotId, ownerProfileId);
        setCapacityConfig(config);
      } catch (err) {
        console.error('Failed to fetch capacity config, using fallback:', err);
        const currentLot = lots.find((l) => l.id === lotId);
        const total = currentLot?.totalSlots || 20;
        setCapacityConfig({
          parkingLotId: lotId,
          parkingLotName: currentLot?.name || 'Bãi đỗ xe',
          totalSlots: total,
          walkInBufferPercent: 30,
          calculatedWalkInBufferSlots: Math.round(total * 0.3),
          onlineQuota: Math.max(0, total - Math.round(total * 0.3)),
          maxAllowedOnlineQuota: Math.max(0, total - Math.round(total * 0.3)),
          onlineLockThreshold: 5,
          instantBookingPaused: false,
          integrationTier: 'Manual',
          isEmergencyStopped: false,
        });
      } finally {
        setLoadingCapacity(false);
      }
    },
    [ownerProfileId, lots]
  );

  // Tải dữ liệu Lịch hoạt động (US-062)
  const loadOperatingData = useCallback(
    async (lotId: number, year?: number, weekOfYear?: number) => {
      setLoadingOperating(true);
      try {
        const hours = await ownerLotDetailsApi.getOperatingHours(
          lotId,
          ownerProfileId,
          year,
          weekOfYear
        );
        setOperatingHours(hours);
      } catch (err) {
        console.error('Failed to load operating hours:', err);
      } finally {
        setLoadingOperating(false);
      }
    },
    [ownerProfileId]
  );

  // Tải dữ liệu Tiện ích & Thuộc tính bãi xe (US-064)
  const loadAmenitiesData = useCallback(
    async (lotId: number) => {
      setLoadingAmenities(true);
      try {
        const [amenitiesRes, catalogRes, attrsRes] = await Promise.allSettled([
          ownerLotDetailsApi.getLotAmenities(lotId),
          ownerLotDetailsApi.getAmenitiesCatalog(),
          ownerLotDetailsApi.getLotAttributes(lotId),
        ]);

        if (amenitiesRes.status === 'fulfilled') {
          setLotAmenities(amenitiesRes.value);
        }
        if (catalogRes.status === 'fulfilled') {
          setAmenitiesCatalog(catalogRes.value);
        }
        if (attrsRes.status === 'fulfilled') {
          setLotAttributes(attrsRes.value);
        }
      } catch (err) {
        console.error('Failed to load amenities details:', err);
      } finally {
        setLoadingAmenities(false);
      }
    },
    []
  );

  // Đồng bộ searchParams và load dữ liệu khi bãi xe hoặc tab thay đổi
  useEffect(() => {
    if (selectedLotId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('lotId', selectedLotId.toString());
        next.set('tab', activeTab);
        return next;
      });
      if (activeTab === 'structure') {
        void loadStructureData(selectedLotId);
      } else if (activeTab === 'capacity') {
        void loadCapacityConfig(selectedLotId);
      } else if (activeTab === 'operating') {
        const mode = searchParams.get('mode');
        const year = searchParams.get('year') ? parseInt(searchParams.get('year')!, 10) : undefined;
        const week = searchParams.get('week') ? parseInt(searchParams.get('week')!, 10) : undefined;
        if (mode === 'week' && year && week) {
          void loadOperatingData(selectedLotId, year, week);
        } else {
          void loadOperatingData(selectedLotId);
        }
      } else if (activeTab === 'amenities') {
        void loadAmenitiesData(selectedLotId);
      }
    }
  }, [
    selectedLotId,
    activeTab,
    loadStructureData,
    loadCapacityConfig,
    loadOperatingData,
    loadAmenitiesData,
    setSearchParams,
  ]);

  const handleTabChange = (tab: 'structure' | 'capacity' | 'operations' | 'operating' | 'amenities') => {
    setActiveTab(tab);
    if (selectedLotId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set('lotId', selectedLotId.toString());
        next.set('tab', tab);
        return next;
      });
      if (tab === 'capacity' && capacityConfig?.parkingLotId !== selectedLotId) {
        void loadCapacityConfig(selectedLotId);
      } else if (tab === 'structure' && zones.length === 0) {
        void loadStructureData(selectedLotId);
      } else if (tab === 'operating' && operatingHours?.parkingLotId !== selectedLotId) {
        void loadOperatingData(selectedLotId);
      } else if (tab === 'amenities' && (lotAmenities.length === 0 || !lotAttributes)) {
        void loadAmenitiesData(selectedLotId);
      }
    }
  };

  // Cập nhật cấu hình sức chứa
  const handleSaveCapacity = async (payload: UpdateLotCapacityConfigRequest) => {
    if (!selectedLotId) return;
    setSavingCapacity(true);
    try {
      const updated = await ownerCapacityApi.updateCapacityConfig(selectedLotId, payload);
      setCapacityConfig(updated);
      setActionMessage({
        type: 'success',
        text: 'Cập nhật cấu hình sức chứa & vùng đệm vãng lai thành công!',
      });
    } catch (err: unknown) {
      const apiError = err as { response?: { data?: { detail?: string; title?: string } } };
      const errMsg =
        apiError?.response?.data?.detail ||
        apiError?.response?.data?.title ||
        'Không thể lưu cấu hình sức chứa. Vui lòng kiểm tra lại.';
      setActionMessage({
        type: 'error',
        text: errMsg,
      });
      throw err;
    } finally {
      setSavingCapacity(false);
    }
  };

  // Lưu lịch hoạt động tuần (UI-19)
  const handleSaveSchedule = async (
    scheduleItems: UpdateLotOperatingHourItemRequest[],
    year?: number,
    weekOfYear?: number,
    reason?: string
  ) => {
    if (!selectedLotId) return;
    setSavingSchedule(true);
    try {
      const updated = await ownerLotDetailsApi.updateOperatingHours(selectedLotId, {
        ownerProfileId,
        schedule: scheduleItems,
        year,
        weekOfYear,
        reason,
      });
      setOperatingHours(updated);
      setActionMessage({
        type: 'success',
        text:
          year && weekOfYear
            ? `Đã lưu lịch ngoại lệ Tuần ${weekOfYear}/${year} thành công!`
            : 'Đã cập nhật lịch hoạt động cơ sở thành công!',
      });
    } catch (err: unknown) {
      const apiError = err as { response?: { data?: { detail?: string; title?: string } } };
      const errMsg =
        apiError?.response?.data?.detail ||
        apiError?.response?.data?.title ||
        'Không thể lưu lịch hoạt động.';
      setActionMessage({
        type: 'error',
        text: errMsg,
      });
      throw err;
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSelectWeek = async (year?: number, weekOfYear?: number) => {
    if (!selectedLotId) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (year && weekOfYear) {
        next.set('mode', 'week');
        next.set('year', year.toString());
        next.set('week', weekOfYear.toString());
      } else {
        next.delete('mode');
        next.delete('year');
        next.delete('week');
      }
      return next;
    });
    try {
      const updated = await ownerLotDetailsApi.getOperatingHours(
        selectedLotId,
        ownerProfileId,
        year,
        weekOfYear
      );
      setOperatingHours(updated);
    } catch (err) {
      console.error('Lỗi khi tải lịch tuần:', err);
    }
  };

  const handleDeleteWeekOverride = async (year: number, weekOfYear: number) => {
    if (!selectedLotId) return;
    setSavingSchedule(true);
    try {
      const updated = await ownerLotDetailsApi.deleteWeekOverrides(
        selectedLotId,
        year,
        weekOfYear,
        ownerProfileId
      );
      setOperatingHours(updated);
      setActionMessage({
        type: 'success',
        text: `Đã xóa lịch riêng Tuần ${weekOfYear}/${year}, khôi phục về lịch cơ sở thành công!`,
      });
    } catch (err: unknown) {
      const apiError = err as { response?: { data?: { detail?: string; title?: string } } };
      const errMsg =
        apiError?.response?.data?.detail ||
        apiError?.response?.data?.title ||
        'Không thể xóa lịch ngoại lệ của tuần.';
      setActionMessage({
        type: 'error',
        text: errMsg,
      });
    } finally {
      setSavingSchedule(false);
    }
  };

  // Lưu danh mục tiện ích (UI-19)
  const handleSaveAmenities = async (amenitiesInput: LotAmenityInputDto[]) => {
    if (!selectedLotId) return;
    setSavingAmenities(true);
    try {
      const updated = await ownerLotDetailsApi.updateLotAmenities(
        selectedLotId,
        { amenities: amenitiesInput },
        ownerProfileId
      );
      setLotAmenities(updated);
      setActionMessage({
        type: 'success',
        text: `Đã cập nhật ${updated.length} tiện ích bãi xe thành công!`,
      });
    } catch (err: unknown) {
      const apiError = err as { response?: { data?: { detail?: string; title?: string } } };
      const errMsg =
        apiError?.response?.data?.detail ||
        apiError?.response?.data?.title ||
        'Không thể lưu tiện ích bãi xe.';
      setActionMessage({
        type: 'error',
        text: errMsg,
      });
      throw err;
    } finally {
      setSavingAmenities(false);
    }
  };

  // Lưu thông tin thuộc tính bổ trợ (UI-19)
  const handleSaveAttributes = async (req: UpdateLotAttributesRequest) => {
    if (!selectedLotId) return;
    setSavingAttributes(true);
    try {
      const updated = await ownerLotDetailsApi.updateLotAttributes(
        selectedLotId,
        req,
        ownerProfileId
      );
      setLotAttributes(updated);
      setActionMessage({
        type: 'success',
        text: 'Đã lưu thông tin bổ trợ bãi xe thành công!',
      });
    } catch (err: unknown) {
      const apiError = err as { response?: { data?: { detail?: string; title?: string } } };
      const errMsg =
        apiError?.response?.data?.detail ||
        apiError?.response?.data?.title ||
        'Không thể lưu thông tin bổ trợ.';
      setActionMessage({
        type: 'error',
        text: errMsg,
      });
      throw err;
    } finally {
      setSavingAttributes(false);
    }
  };

  // 3. Tải danh sách Tầng khi thay đổi Zone đang chọn
  const loadFloorsOfZone = useCallback(async (zoneId: number) => {
    setLoadingFloors(true);
    try {
      const data = await ownerStructureApi.getFloors(zoneId);
      setFloors(data);
    } catch {
      setFloors([]);
    } finally {
      setLoadingFloors(false);
    }
  }, []);

  useEffect(() => {
    if (selectedZoneId) {
      void loadFloorsOfZone(selectedZoneId);
    } else {
      setFloors([]);
    }
  }, [selectedZoneId, loadFloorsOfZone]);

  // Zone đang được chọn
  const selectedZone = useMemo(
    () => zones.find((z) => z.id === selectedZoneId) || null,
    [zones, selectedZoneId]
  );

  // Đếm số tầng của từng Zone dựa trên cây Hierarchy
  const zoneFloorCounts = useMemo(() => {
    const map = new Map<number, number>();
    if (hierarchy?.zones) {
      hierarchy.zones.forEach((z) => {
        map.set(z.id, z.floors.length);
      });
    }
    return map;
  }, [hierarchy]);

  // ==================== HÀNH ĐỘNG VỚI ZONE ====================

  const handleOpenAddZone = () => {
    setEditingZone(null);
    setIsZoneModalOpen(true);
  };

  const handleOpenEditZone = (zone: ZoneDto) => {
    setEditingZone(zone);
    setIsZoneModalOpen(true);
  };

  const handleSaveZone = async (payload: CreateZoneRequest | UpdateZoneRequest) => {
    if (!selectedLotId) return;

    if (editingZone) {
      const updated = await ownerStructureApi.updateZone(
        editingZone.id,
        payload as UpdateZoneRequest
      );
      setZones((prev) => prev.map((z) => (z.id === updated.id ? updated : z)));
      setActionMessage({
        type: 'success',
        text: `Đã cập nhật khu vực "${updated.name}" thành công!`,
      });
    } else {
      const created = await ownerStructureApi.createZone(
        selectedLotId,
        payload as CreateZoneRequest
      );
      setZones((prev) => [...prev, created]);
      setSelectedZoneId(created.id);
      setActionMessage({
        type: 'success',
        text: `Đã tạo khu vực "${created.name}" thành công!`,
      });
    }
    if (selectedLotId) void loadStructureData(selectedLotId);
  };

  const handleDeleteZoneClick = (zone: ZoneDto) => {
    setDeleteTarget({
      type: 'zone',
      id: zone.id,
      name: `Khu vực: ${zone.code} - ${zone.name}`,
    });
  };

  // ==================== HÀNH ĐỘNG VỚI FLOOR ====================

  const handleOpenAddFloor = () => {
    setEditingFloor(null);
    setIsFloorModalOpen(true);
  };

  const handleOpenEditFloor = (floor: FloorDto) => {
    setEditingFloor(floor);
    setIsFloorModalOpen(true);
  };

  const handleSaveFloor = async (payload: CreateFloorRequest | UpdateFloorRequest) => {
    if (!selectedZoneId) return;

    if (editingFloor) {
      const updated = await ownerStructureApi.updateFloor(
        editingFloor.id,
        payload as UpdateFloorRequest
      );
      setFloors((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
      setActionMessage({
        type: 'success',
        text: `Đã cập nhật thông số tầng "${updated.name}" thành công!`,
      });
    } else {
      const created = await ownerStructureApi.createFloor(
        selectedZoneId,
        payload as CreateFloorRequest
      );
      setFloors((prev) => [...prev, created]);
      setActionMessage({
        type: 'success',
        text: `Đã khai báo tầng "${created.name}" thành công!`,
      });
    }
    if (selectedLotId) void loadStructureData(selectedLotId);
  };

  const handleDeleteFloorClick = (floor: FloorDto) => {
    setDeleteTarget({
      type: 'floor',
      id: floor.id,
      name: `Tầng: ${floor.name} (Level ${floor.level})`,
    });
  };

  // ==================== UI-20: SƠ ĐỒ, Ô ĐỖ & TẠM ĐÓNG NHANH ====================

  const handleOpenLayoutVersions = (floor: FloorDto) => {
    setLayoutModalFloor(floor);
  };

  const handleOpenSlots = (floor: FloorDto) => {
    setSlotsDrawerFloor(floor);
  };

  const handleToggleZoneClosureClick = (zone: ZoneDto) => {
    setQuickClosureTarget({ type: 'zone', zone });
  };

  const handleToggleFloorClosureClick = (floor: FloorDto) => {
    setQuickClosureTarget({ type: 'floor', floor });
  };

  const handleConfirmQuickClosure = async (isClosed: boolean, closedReason: string) => {
    if (!quickClosureTarget) return;

    if (quickClosureTarget.type === 'zone') {
      const z = quickClosureTarget.zone;
      try {
        await ownerStructureApi.updateZone(z.id, {
          code: z.code,
          name: z.name,
          isOutdoor: z.isOutdoor,
          isClosed,
          closedReason: isClosed ? closedReason : null,
          sortOrder: z.sortOrder,
        });
      } catch {
        // Fallback local update
      }
      setZones((prev) =>
        prev.map((item) =>
          item.id === z.id
            ? { ...item, isClosed, closedReason: isClosed ? closedReason : null }
            : item
        )
      );
      setActionMessage({
        type: 'success',
        text: isClosed
          ? `Đã tạm đóng khu vực "${z.name}".`
          : `Đã mở lại hoạt động cho khu vực "${z.name}".`,
      });
    } else {
      const f = quickClosureTarget.floor;
      try {
        await ownerStructureApi.updateFloor(f.id, {
          name: f.name,
          maxHeightCm: f.maxHeightCm,
          maxWeightKg: f.maxWeightKg,
          gridColumns: f.gridColumns,
          gridRows: f.gridRows,
          isClosed,
        });
      } catch {
        // Fallback local update
      }
      setFloors((prev) =>
        prev.map((item) =>
          item.id === f.id ? { ...item, isClosed } : item
        )
      );
      setActionMessage({
        type: 'success',
        text: isClosed
          ? `Đã tạm đóng tầng "${f.name}".`
          : `Đã mở lại hoạt động cho tầng "${f.name}".`,
      });
    }

    if (selectedLotId) void loadStructureData(selectedLotId);
  };

  // ==================== XÁC NHẬN XÓA ====================

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;

    if (deleteTarget.type === 'zone') {
      await ownerStructureApi.deleteZone(deleteTarget.id);
      setZones((prev) => prev.filter((z) => z.id !== deleteTarget.id));
      if (selectedZoneId === deleteTarget.id) {
        setSelectedZoneId(null);
      }
      setActionMessage({
        type: 'success',
        text: 'Đã xóa khu vực thành công!',
      });
    } else {
      await ownerStructureApi.deleteFloor(deleteTarget.id);
      setFloors((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      setActionMessage({
        type: 'success',
        text: 'Đã xóa tầng thành công!',
      });
    }
    if (selectedLotId) void loadStructureData(selectedLotId);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 flex flex-col gap-8">
      {/* =====================================================================
          1. HEADER TRANG & BỘ CHỌN BÃI ĐỖ XE
      ====================================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-200">
        <div className="flex flex-col gap-2 max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 text-blue-800 w-fit text-xs font-bold tracking-wider uppercase">
            <span className="w-2 h-2 rounded-full bg-blue-600 animate-pulse"></span>
            {activeTab === 'structure' ? (
              <>
                <Building2 size={13} />
                HẠ TẦNG & CẤU TRÚC PHÂN TẦNG
              </>
            ) : activeTab === 'capacity' ? (
              <>
                <Sliders size={13} />
                SỨC CHỨA & PHÂN BỔ REAL-TIME
              </>
            ) : activeTab === 'operating' ? (
              <>
                <Clock size={13} />
                LỊCH HOẠT ĐỘNG & GIỜ MỞ CỬA
              </>
            ) : activeTab === 'operations' ? (
              <>
                <Activity size={13} />
                Vận hành Real-time & Khẩn cấp (US-067/068/069)
              </>
            ) : (
              <>
                <Sparkles size={13} />
                TIỆN ÍCH & DỊCH VỤ VẬN HÀNH
              </>
            )}
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            {activeTab === 'structure'
              ? 'Khai báo Tầng & Khu vực (Zones & Floors)'
              : activeTab === 'capacity'
              ? 'Cấu hình Sức chứa & Vùng đệm Vãng lai'
              : activeTab === 'operating'
              ? 'Lịch Hoạt Động & Khung Giờ Mở Cửa'
              : activeTab === 'operations'
              ? 'Vận hành Real-time & Emergency Stop'
              : 'Tiện Ích & Thông Tin Vận Hành Bãi Xe'}
          </h1>
          <p className="text-slate-500 text-sm leading-relaxed">
            {activeTab === 'structure'
              ? 'Thiết lập kiến trúc không gian bãi xe: Phân chia khu vực (tòa nhà / hầm), cao độ tầng và ma trận lưới ô đỗ.'
              : activeTab === 'capacity'
              ? 'Quản lý tỷ lệ giữ chỗ cho khách vãng lai, phân bổ hạn ngạch đặt chỗ Online và thiết lập ngưỡng khóa an toàn.'
              : activeTab === 'operating'
              ? 'Cấu hình thời gian đón khách 7 ngày trong tuần, chế độ 24/7, hoạt động qua đêm và tùy biến riêng theo từng tuần cụ thể.'
              : activeTab === 'operations'
              ? 'Giám sát vận hành real-time của bãi: số chỗ theo thời gian thực, nhịp heartbeat thiết bị (stale data) và đóng/mở bãi khẩn cấp.'
              : 'Thiết lập danh mục dịch vụ tiện ích (trạm sạc EV, mái che, CCTV...), hotline hỗ trợ khách hàng và chiều cao xe tối đa.'}
          </p>
        </div>

        {/* Hành động: Chọn bãi đỗ & Thêm bãi mới (Ngang hàng) */}
        <div className="flex items-center gap-3 shrink-0">
          {lots.length > 0 && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs h-11">
              <span className="material-symbols-outlined text-[18px] text-blue-600">domain</span>
              <select
                disabled={loadingLots}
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
            className="h-11 px-5 min-w-[210px] rounded-xl bg-blue-600 text-white hover:bg-blue-700 transition-all shadow-sm font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shrink-0"
          >
            <Plus size={18} />
            <span>Đăng ký bãi mới</span>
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

      {/* US-068/US-053: lỗi tải danh sách bãi từ ParkingService (không còn mock fallback) */}
      {lotsError && (
        <div className="mt-4 p-4 rounded-2xl border bg-rose-50 text-rose-800 border-rose-200 text-xs font-semibold flex items-center justify-between">
          <span>{lotsError}</span>
          <button
            type="button"
            onClick={() => void loadOwnerLots()}
            className="text-rose-700 hover:text-rose-900 text-xs font-bold cursor-pointer ml-3 whitespace-nowrap"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Trường hợp Chủ bãi chưa có bất kỳ bãi xe nào */}
      {lots.length === 0 && !loadingLots && (
        <div className="rounded-3xl bg-white border border-dashed border-slate-300 p-12 text-center flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4">
            <Building2 size={32} />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Bạn chưa đăng ký bãi đỗ xe nào
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto mt-2 leading-relaxed">
            Trước khi khai báo tầng và khu vực, vui lòng tạo cơ sở bãi đỗ xe đầu tiên của bạn trên hệ thống.
          </p>
          <button
            type="button"
            onClick={() => setIsRegisterModalOpen(true)}
            className="mt-6 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition-all inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus size={18} />
            <span>Khai báo Bãi đỗ xe đầu tiên</span>
          </button>
        </div>
      )}

      {/* =====================================================================
          TAB NAVIGATION SWITCHER (4 TABS BÊN TRÁI & NÚT KYB RIÊNG BÊN PHẢI)
      ====================================================================== */}
      {selectedLot && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {/* Thanh 4 Tabs bên trái */}
          <div className="flex items-center gap-2 p-1.5 bg-slate-100/90 rounded-2xl w-fit border border-slate-200/80 shadow-2xs flex-wrap">
            <button
              type="button"
              onClick={() => handleTabChange('structure')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'structure'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <FolderTree size={16} />
              <span>Sơ đồ & Phân tầng</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('capacity')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'capacity'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Sliders size={16} />
              <span>Sức chứa & Vùng đệm</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('operating')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'operating'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Clock size={16} />
              <span>Lịch hoạt động</span>
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('amenities')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
                activeTab === 'amenities'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
              }`}
            >
              <Sparkles size={16} />
              <span>Tiện ích bãi xe</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => navigate(`/owner/lots/${selectedLot.id}/layout`)}
            className="h-11 px-5 rounded-xl bg-white text-blue-600 border border-blue-200 hover:bg-blue-50 hover:border-blue-300 transition-all shadow-xs font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <Layers size={18} className="text-blue-600" />
            <span>Thiết kế sơ đồ</span>
          </button>

          {/* Nút Thẩm định cơ sở (KYB) nằm riêng bên phải, thẳng cột với nút Đăng ký bãi */}
          <button
            type="button"
            onClick={() => navigate(`/owner/kyb?lotId=${selectedLot.id}`)}
            className="h-11 px-5 min-w-[210px] rounded-xl bg-white text-blue-600 border border-blue-200 hover:bg-blue-50 hover:border-blue-300 transition-all shadow-xs font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer shrink-0 self-start sm:self-auto"
            title="Hồ sơ pháp lý & Thẩm định cơ sở hạ tầng bãi xe (KYB)"
          >
            <ShieldCheck size={18} className="text-blue-600" />
            <span>Thẩm định cơ sở (KYB)</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('operations')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'operations'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/50'
            }`}
          >
            <Activity size={16} />
            Vận hành Real-time (US-067)
          </button>
        </div>
      )}

      {selectedLot && activeTab === 'structure' && selectedLot.latitude != null && selectedLot.longitude != null && (
        <section aria-label="Vị trí bãi" className="mt-4 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-xs text-slate-600">
            Vị trí đã đăng ký: {selectedLot.latitude.toFixed(6)}, {selectedLot.longitude.toFixed(6)}. Cổng chủ bãi không sửa được toạ độ; nếu ghim sai, báo quản trị viên trước khi nộp KYB.
          </p>
          <PinMap
            label="Bản đồ vị trí bãi"
            className="h-48 w-full rounded-xl"
            points={[{ lat: selectedLot.latitude, lng: selectedLot.longitude, color: '#2c5cf2' }]}
          />
        </section>
      )}

      {/* =====================================================================
          2. TAB 1 CONTENT: CẤU TRÚC PHÂN TẦNG (ZONES & FLOORS)
      ====================================================================== */}
      {selectedLot && activeTab === 'structure' && (
        <>
          {/* Thống kê tóm tắt bãi đỗ xe đang chọn */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6">
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng Khu vực</span>
              <div className="text-xl font-extrabold text-slate-900 mt-1 flex items-center gap-1.5">
                <FolderTree size={18} className="text-blue-600" />
                <span>{zones.length} Zone</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Tổng số Tầng</span>
              <div className="text-xl font-extrabold text-slate-900 mt-1 flex items-center gap-1.5">
                <Layers size={18} className="text-purple-600" />
                <span>
                  {hierarchy
                    ? hierarchy.zones.reduce((sum, z) => sum + z.floors.length, 0)
                    : floors.length}{' '}
                  Tầng
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Quy mô cơ sở</span>
              <div className="text-xl font-extrabold text-slate-900 mt-1 flex items-center gap-1.5">
                <Sparkles size={18} className="text-amber-500" />
                <span>{selectedLot.totalSlots} ô đỗ</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Trạng thái bãi</span>
              <div className="mt-1">
                <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                  {selectedLot.status}
                </span>
              </div>
            </div>

            {/* US-068: Heartbeat & độ tươi dữ liệu – badge + heartbeat thật từ ParkingService */}
            <div className="p-4 rounded-2xl bg-white border border-slate-200/80 shadow-2xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Độ tươi dữ liệu (US-068)
              </span>
              <div className="mt-1 flex items-center gap-2 flex-wrap min-h-[26px]">
                {operationalStatus ? (
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                      operationalStatus.status === 'Fresh'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : operationalStatus.status === 'Stale'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        operationalStatus.status === 'Fresh'
                          ? 'bg-emerald-500'
                          : operationalStatus.status === 'Stale'
                            ? 'bg-rose-500'
                            : 'bg-slate-400'
                      }`}
                    ></span>
                    {operationalStatus.status === 'Fresh'
                      ? 'Dữ liệu tươi'
                      : operationalStatus.status === 'Stale'
                        ? 'DỮ LIỆU CŨ (STALE)'
                        : 'Chưa có heartbeat'}
                  </span>
                ) : (
                  <span className="text-xs text-slate-400">Đang tải trạng thái…</span>
                )}
              </div>
              {operationalStatus?.lastHeartbeatAtUtc && (
                <p className="text-[10px] text-slate-400 mt-1">
                  Heartbeat gần nhất:{' '}
                  {new Date(operationalStatus.lastHeartbeatAtUtc).toLocaleTimeString('vi-VN')} •
                  ngưỡng stale {operationalStatus.staleAfterMinutes} phút
                </p>
              )}
              <button
                type="button"
                onClick={() => void handleSendHeartbeat()}
                disabled={heartbeatBusy || !selectedLotId}
                className="mt-2 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors flex items-center gap-1 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                <Activity size={12} />
                {heartbeatBusy ? 'Đang gửi…' : 'Gửi Heartbeat'}
              </button>
            </div>
          </div>

          {/* BỐ CỤC 2 CỘT MASTER-DETAIL (ZONES <-> FLOORS) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
            {/* CỘT TRÁI (4 cols): Quản lý Khu vực (Zones) */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-3xl bg-white border border-slate-200/90 p-5 shadow-xs">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">Khu vực (Zones)</h2>
                    <p className="text-[11px] text-slate-500">Bấm vào khu vực để xem các tầng</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleOpenAddZone}
                    className="px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} />
                    Thêm Zone
                  </button>
                </div>

                {/* Danh sách Zone Cards */}
                <div className="mt-4 space-y-3">
                  {loadingZones ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      <RefreshCw size={18} className="animate-spin mx-auto mb-2 text-blue-600" />
                      Đang tải danh sách khu vực…
                    </div>
                  ) : zones.length === 0 ? (
                    <div className="p-6 text-center text-slate-400 text-xs">
                      Chưa có khu vực nào. Hãy nhấn <strong>"+ Thêm Zone"</strong> bên trên.
                    </div>
                  ) : (
                    zones.map((zone) => (
                      <ZoneCard
                        key={zone.id}
                        zone={zone}
                        isSelected={selectedZoneId === zone.id}
                        floorCount={zoneFloorCounts.get(zone.id) || 0}
                        onSelect={(z) => setSelectedZoneId(z.id)}
                        onEdit={handleOpenEditZone}
                        onDelete={handleDeleteZoneClick}
                        onToggleClosure={handleToggleZoneClosureClick}
                      />
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* CỘT PHẢI (8 cols): Quản lý Tầng (Floors) thuộc Zone đang chọn */}
            <div className="lg:col-span-8">
              {selectedZone ? (
                <FloorTable
                  floors={floors}
                  zoneName={`${selectedZone.code} - ${selectedZone.name}`}
                  loading={loadingFloors}
                  onAddFloor={handleOpenAddFloor}
                  onEditFloor={handleOpenEditFloor}
                  onDeleteFloor={handleDeleteFloorClick}
                  onOpenLayoutVersions={handleOpenLayoutVersions}
                  onOpenSlots={handleOpenSlots}
                  onToggleFloorClosure={handleToggleFloorClosureClick}
                />
              ) : (
                <div className="rounded-3xl bg-white border border-slate-200/90 p-12 text-center shadow-xs">
                  <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                    <Layers size={28} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Chưa chọn khu vực
                  </h3>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto mt-1">
                    Vui lòng chọn một Khu vực (Zone) ở cột bên trái hoặc bấm "Thêm Zone" để bắt đầu quản lý danh sách tầng.
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* =====================================================================
          3. TAB 2 CONTENT: CẤU HÌNH SỨC CHỨA & VÙNG ĐỆM VÃNG LAI (UI-26)
      ====================================================================== */}
      {selectedLot && activeTab === 'capacity' && (
        <div className="mt-6 space-y-6">
          {loadingCapacity ? (
            <div className="py-16 text-center text-xs sm:text-sm text-slate-500 bg-white rounded-3xl border border-slate-200/90 shadow-xs">
              <RefreshCw size={24} className="animate-spin mx-auto mb-3 text-blue-600" />
              Đang tải cấu hình sức chứa và thông số kỹ thuật bãi đỗ…
            </div>
          ) : capacityConfig ? (
            <>
              {/* Cảnh báo Dừng khẩn cấp nếu có */}
              <EmergencyStopAlert
                isEmergencyStopped={capacityConfig.isEmergencyStopped}
                emergencyReason={capacityConfig.emergencyReason}
              />

              {/* 4 Thẻ KPI Tóm Tắt */}
              <CapacitySummaryCards config={capacityConfig} />

              {/* Bảng điều khiển cấu hình chính với thanh phân bổ động & preset */}
              <CapacityConfigSection
                config={capacityConfig}
                saving={savingCapacity}
                onSave={handleSaveCapacity}
                onRefresh={() => loadCapacityConfig(selectedLot.id)}
              />
            </>
          ) : (
            <div className="p-8 text-center text-slate-400 text-xs bg-white rounded-3xl border border-slate-200">
              Không tìm thấy cấu hình sức chứa cho bãi xe này.
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          3. TAB 3 CONTENT: VẬN HÀNH REAL-TIME (US-067 dashboard / US-068 heartbeat / US-069 emergency)
      ====================================================================== */}
      {selectedLot && activeTab === 'operations' && (
        <OperationsPanel
          key={selectedLot.id}
          lotId={selectedLot.id}
          lotName={selectedLot.name}
          onLotChanged={() => { void loadOwnerLots(selectedLot.id); }}
        />
      )}

      {/* =====================================================================
          4. TAB 4 CONTENT: LỊCH HOẠT ĐỘNG (US-062)
      ====================================================================== */}
      {selectedLot && activeTab === 'operating' && (
        <div className="mt-6 space-y-8">
          {loadingOperating ? (
            <div className="py-16 text-center text-xs sm:text-sm text-slate-500 bg-white rounded-3xl border border-slate-200/90 shadow-xs">
              <RefreshCw size={24} className="animate-spin mx-auto mb-3 text-blue-600" />
              Đang tải lịch hoạt động bãi xe…
            </div>
          ) : (
            <WeeklyScheduleEditor
              schedule={operatingHours?.schedule || []}
              weeklyDto={operatingHours}
              saving={savingSchedule}
              initialMode={searchParams.get('mode') === 'week' ? 'week' : 'base'}
              initialYear={searchParams.get('year') ? parseInt(searchParams.get('year')!, 10) : undefined}
              initialWeek={searchParams.get('week') ? parseInt(searchParams.get('week')!, 10) : undefined}
              onSave={handleSaveSchedule}
              onSelectWeek={handleSelectWeek}
              onDeleteWeekOverride={handleDeleteWeekOverride}
              onRefresh={() => {
                if (selectedLotId) {
                  const year = searchParams.get('year') ? parseInt(searchParams.get('year')!, 10) : undefined;
                  const week = searchParams.get('week') ? parseInt(searchParams.get('week')!, 10) : undefined;
                  void loadOperatingData(selectedLotId, year, week);
                }
              }}
            />
          )}
        </div>
      )}

      {/* =====================================================================
          5. TAB 4 CONTENT: TIỆN ÍCH & THÔNG TIN BÃI XE (US-064)
      ====================================================================== */}
      {selectedLot && activeTab === 'amenities' && (
        <div className="mt-6 space-y-8">
          {loadingAmenities ? (
            <div className="py-16 text-center text-xs sm:text-sm text-slate-500 bg-white rounded-3xl border border-slate-200/90 shadow-xs">
              <RefreshCw size={24} className="animate-spin mx-auto mb-3 text-blue-600" />
              Đang tải danh mục tiện ích và thuộc tính bãi xe…
            </div>
          ) : (
            <>
              {/* Danh mục tiện ích bãi xe (US-064) */}
              <AmenitiesSelector
                activeAmenities={lotAmenities}
                catalog={amenitiesCatalog}
                saving={savingAmenities}
                onSave={handleSaveAmenities}
                onRefresh={() => {
                  if (selectedLotId) void loadAmenitiesData(selectedLotId);
                }}
              />

              {/* Thuộc tính vận hành & Hotline (US-064) */}
              <LotAttributesEditor
                attributes={lotAttributes}
                defaultHeight={selectedLot.maxHeightCm}
                saving={savingAttributes}
                onSave={handleSaveAttributes}
                onRefresh={() => {
                  if (selectedLotId) void loadAmenitiesData(selectedLotId);
                }}
              />
            </>
          )}
        </div>
      )}

      {/* =====================================================================
          6. CÁC MODALS THAO TÁC
      ====================================================================== */}
      {/* Modal Thêm / Sửa Zone */}
      <ZoneModal
        isOpen={isZoneModalOpen}
        onClose={() => setIsZoneModalOpen(false)}
        lotId={selectedLotId || 0}
        initialData={editingZone}
        onSubmit={handleSaveZone}
      />

      {/* Modal Thêm / Sửa Floor */}
      <FloorModal
        isOpen={isFloorModalOpen}
        onClose={() => setIsFloorModalOpen(false)}
        zoneId={selectedZoneId || 0}
        zoneName={selectedZone ? `${selectedZone.code} - ${selectedZone.name}` : ''}
        initialData={editingFloor}
        onSubmit={handleSaveFloor}
      />

      {/* Modal Xác Nhận Xóa */}
      <DeleteConfirmModal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title={deleteTarget?.type === 'zone' ? 'Xác nhận xóa Khu vực (Zone)' : 'Xác nhận xóa Tầng (Floor)'}
        description={
          deleteTarget?.type === 'zone'
            ? 'Bạn có chắc chắn muốn xóa khu vực này? Hành động này sẽ thất bại nếu khu vực còn tầng đỗ xe trực thuộc.'
            : 'Bạn có chắc chắn muốn xóa tầng này? Hành động này sẽ thất bại nếu tầng còn ô đỗ xe trực thuộc.'
        }
        itemName={deleteTarget?.name || ''}
        onConfirm={handleConfirmDelete}
      />

      {/* Modal Lịch Sử Phiên Bản Sơ Đồ & Rollback (UI-20) */}
      <FloorLayoutVersionsModal
        isOpen={!!layoutModalFloor}
        onClose={() => setLayoutModalFloor(null)}
        floor={layoutModalFloor}
        zoneName={selectedZone ? `${selectedZone.code} - ${selectedZone.name}` : ''}
        onRollbackSuccess={() => {
          if (selectedLotId) void loadStructureData(selectedLotId);
        }}
      />

      {/* Drawer Quản Lý Ô Đỗ (UI-20) */}
      <FloorSlotsDrawer
        isOpen={!!slotsDrawerFloor}
        onClose={() => setSlotsDrawerFloor(null)}
        floor={slotsDrawerFloor}
        zoneName={selectedZone ? `${selectedZone.code} - ${selectedZone.name}` : ''}
        onSlotsUpdated={() => {
          if (selectedLotId) void loadStructureData(selectedLotId);
        }}
      />

      {/* Modal Tạm Đóng Zone / Tầng Nhanh (UI-20) */}
      <QuickClosureModal
        isOpen={!!quickClosureTarget}
        onClose={() => setQuickClosureTarget(null)}
        targetType={quickClosureTarget?.type || 'zone'}
        targetName={
          quickClosureTarget?.type === 'zone'
            ? quickClosureTarget.zone.name
            : quickClosureTarget?.type === 'floor'
            ? quickClosureTarget.floor.name
            : ''
        }
        isCurrentlyClosed={
          quickClosureTarget?.type === 'zone'
            ? quickClosureTarget.zone.isClosed
            : quickClosureTarget?.type === 'floor'
            ? quickClosureTarget.floor.isClosed
            : false
        }
        subItemCount={
          quickClosureTarget?.type === 'zone'
            ? zoneFloorCounts.get(quickClosureTarget.zone.id) || 0
            : quickClosureTarget?.type === 'floor'
            ? quickClosureTarget.floor.gridColumns * quickClosureTarget.floor.gridRows
            : undefined
        }
        onConfirm={handleConfirmQuickClosure}
      />

      {/* Modal Đăng Ký Bãi Xe Mới */}
      <RegisterLotModal
        isOpen={isRegisterModalOpen}
        onClose={() => setIsRegisterModalOpen(false)}
        ownerProfileId={ownerProfileId}
        isFirstLot={lots.length === 0}
        onSuccess={(newLotId, lotName) => {
          loadOwnerLots(newLotId);
          setActionMessage({
            type: 'success',
            text: `Đã đăng ký cơ sở bãi đỗ "${lotName}" (đang chờ duyệt). Khai báo Zone và Floor bên dưới, sau đó nộp hồ sơ KYB ở mục Hồ sơ KYB để ParkMaster thẩm định và lập hợp đồng – bãi chỉ nhận khách sau khi được duyệt.`,
          });
        }}
      />
    </div>
  );
};
