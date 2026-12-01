import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useAppDispatch, useAppSelector } from '@/store';
import { sendBookingConfirmedNotification } from '@/store/slices/notificationSlice';
import { fetchVehicles } from '@/store/slices/vehicleSlice';
import { useParkingHub, type SlotStateChangedEvent } from '@/realtime/useParkingHub';
import { parkingApi } from '@/api/parkingApi';
import { bookingApi } from '@/api/bookingApi';
import { paymentApi } from '@/api/paymentApi';
import type { BookingDetailDto } from '@/types/booking';
import type { AppliedPromotionDto, VietQrPaymentDto } from '@/types/payment';
import type {
  ParkingLotSearchItemDto,
  FloorLayoutDto,
  LayoutCellDto,
  ParkingLotHierarchyDto,
  SlotHierarchyDto,
} from '@/types/parking';

const toLocalInput = (d: Date): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// ==========================================
// 1. UTILITY: FORMAT TÊN BÃI GỌN GÀNG CHO MARKER
// ==========================================
const formatLotMarkerName = (name: string): string => {
  return name
    .replace(/^Bãi xe\s+/i, '')
    .replace(/^Tòa nhà\s+/i, '')
    .replace(/^Trung tâm\s+/i, '')
    .replace(/\s*\(B\d+\)$/i, '')
    .replace(/\s*\(P\d+\)$/i, '')
    .trim();
};

// ==========================================
// 2. BỘ SINH MA TRẬN 2D TRỰC QUAN TIÊU CHUẨN CỦA DRIVER
// (Tái hiện chuẩn sơ đồ 2D trực quan: 2 làn đường lưu thông, cổng VÀO/RA, ô EV & khớp 100% tổng số slot bãi)
// ==========================================
interface GenerateFallbackMatrixOptions {
  targetSlots?: number;
  floorId?: number;
  floorName?: string;
  floorLevel?: number;
  availableSlots?: number;
  existingSlots?: SlotHierarchyDto[];
}

const generateFallbackMatrix = (options?: GenerateFallbackMatrixOptions): FloorLayoutDto => {
  const {
    targetSlots = 60,
    floorId = 0,
    floorName = 'Tầng hầm',
    floorLevel = 0,
    availableSlots,
    existingSlots = [],
  } = options || {};

  // Xác định prefix theo cao độ: G- cho trệt (0), B1- / B2- cho hầm (<0), F1- / F2- cho tầng lầu (>0)
  let prefix = 'S-';
  if (floorLevel < 0) {
    prefix = `B${Math.abs(floorLevel)}-`;
  } else if (floorLevel === 0) {
    prefix = 'G-';
  } else {
    prefix = `F${floorLevel}-`;
  }

  // Tra cứu dữ liệu slot thực tế từ CSDL nếu có
  const existingSlotMap = new Map<string, SlotHierarchyDto>();
  existingSlots.forEach((s) => {
    if (s.code) existingSlotMap.set(s.code.trim().toUpperCase(), s);
  });

  // Mẫu kiến trúc bãi đỗ 2D tiêu chuẩn của Driver: 6 hàng gồm 4 hàng slot và 2 làn đường lưu thông
  // Row 0: Slot | Row 1: Road (Cổng Vào) | Row 2: Slot | Row 3: Slot | Row 4: Road (Cổng Ra) | Row 5: Slot
  const rowPattern: Array<'slot' | 'road'> = ['slot', 'road', 'slot', 'slot', 'road', 'slot'];
  const rows = 6;
  const slotRowsCount = 4; // y = 0, 2, 3, 5

  // Số cột cần thiết để dàn đều toàn bộ tổng số slot của bãi/tầng (tối thiểu 10 cột)
  const columns = Math.max(10, Math.ceil(targetSlots / slotRowsCount));

  // Xác định số lượng slot bận: Nếu bãi mới tạo chưa có xe đỗ, toàn bộ slot đều là Available (trống)
  const isAllAvailable = availableSlots === undefined || availableSlots >= targetSlots;
  const occupiedLimit = isAllAvailable ? 0 : Math.max(0, targetSlots - availableSlots);
  let occupiedCount = 0;

  const cells: LayoutCellDto[] = [];
  let slotIndex = 1;

  for (let y = 0; y < rows; y++) {
    const rowType = rowPattern[y % rowPattern.length];
    for (let x = 0; x < columns; x++) {
      if (rowType === 'road') {
        const isEntry = y === 1 && x === 0;
        const isExit = y === 4 && x === columns - 1;
        const type = isEntry ? 'entry' : isExit ? 'exit' : 'road';
        cells.push({ x, y, type, widthCells: 1, heightCells: 1 });
      } else {
        // Hàng ô đỗ xe (slot)
        if (slotIndex <= targetSlots) {
          const currentCode = `${prefix}${String(slotIndex).padStart(2, '0')}`;
          const existing = existingSlotMap.get(currentCode.toUpperCase());

          // Trạng thái ô: Ưu tiên CSDL; nếu bãi mới tạo -> Available
          let state: 'Available' | 'Occupied' | 'Reserved' = 'Available';
          if (existing?.state) {
            state = existing.state as 'Available' | 'Occupied' | 'Reserved';
          } else if (occupiedLimit > 0 && occupiedCount < occupiedLimit) {
            if ((x * 3 + y * 7) % 5 === 0) {
              state = 'Occupied';
              occupiedCount++;
            }
          }

          // Ô sạc điện EV: ưu tiên cấu hình thực tế hoặc bố trí định kỳ ~15-20% ô
          const isEv = existing?.slotType === 'EVCharging' || (!existing && (slotIndex % 6 === 0 || (x + y) % 5 === 0));

          cells.push({
            x,
            y,
            type: 'slot',
            code: currentCode,
            slotType: isEv ? 'EVCharging' : 'Standard',
            maxVehicleType: existing?.maxVehicleType || 'Suv',
            state,
            widthCells: 1,
            heightCells: 1,
          });
          slotIndex++;
        } else {
          // Lối đi / vỉa hè phụ nếu số slot nhỏ hơn ma trận đầy đủ
          cells.push({ x, y, type: 'road', widthCells: 1, heightCells: 1 });
        }
      }
    }
  }

  return {
    floorId,
    floorName,
    level: floorLevel,
    versionNo: 1,
    isPublished: true,
    columns,
    rows,
    cells,
  };
};

export const SmartParkingFinderPage: React.FC = () => {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const { user } = useAppSelector((state) => state.auth);
  const { vehicles } = useAppSelector((state) => state.vehicle);
  const userId = user?.id || 5;

  // ==========================================
  // STATE MANAGEMENT
  // ==========================================
  // 1. Tọa độ GPS thực tế (mặc định trung tâm TP.HCM nếu chưa cấp quyền)
  const [coords, setCoords] = useState<{ lat: number; lng: number }>({
    lat: 10.7769,
    lng: 106.7009,
  });
  const [isLocatingGps, setIsLocatingGps] = useState<boolean>(false);
  const [gpsStatusText, setGpsStatusText] = useState<string>('Vị trí trung tâm TP.HCM');

  // 2. Bộ lọc tìm kiếm
  const [destinationQuery, setDestinationQuery] = useState<string>('');
  const [radiusKm, setRadiusKm] = useState<number>(5);
  const [vehicleHeightFilter, setVehicleHeightFilter] = useState<number>(0); // 0 = tất cả
  const [onlyEvCharging, setOnlyEvCharging] = useState<boolean>(false);

  // 3. Danh sách bãi xe thực tế từ Backend
  const [parkingLots, setParkingLots] = useState<ParkingLotSearchItemDto[]>([]);
  const [isLoadingLots, setIsLoadingLots] = useState<boolean>(true);
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);

  // 4. Phân trang danh sách bãi xe (3 bãi / trang để không bị cuộn dài)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const ITEMS_PER_PAGE = 3;

  // 5. Khung xem bên phải: Tab 'map' hoặc 'layout2d'
  const [activeViewTab, setActiveViewTab] = useState<'map' | 'layout2d'>('map');
  const [isBottomCardCollapsed, setIsBottomCardCollapsed] = useState<boolean>(true);
  const [mapZoom, setMapZoom] = useState<number>(15);

  // Tối ưu Mobile: Chuyển đổi giữa Danh sách bãi và Bản đồ tương tác
  const [mobileTab, setMobileTab] = useState<'list' | 'map'>('list');

  // 6. Cấu trúc tầng & Sơ đồ ma trận 2D
  const [availableFloors, setAvailableFloors] = useState<
    Array<{ id: number; name: string; level: number; zoneName: string; slots?: SlotHierarchyDto[] }>
  >([]);
  const [selectedFloorId, setSelectedFloorId] = useState<number | null>(null);
  const [floorLayout, setFloorLayout] = useState<FloorLayoutDto | null>(null);
  const [selectedSlotCode, setSelectedSlotCode] = useState<string | null>(null);
  const [slotConflictNotice, setSlotConflictNotice] = useState<string | null>(null);
  const [isLoadingLayout, setIsLoadingLayout] = useState<boolean>(false);

  // 7. Modal Checkout (Dịch vụ tiện ích & Phương thức thanh toán thật)
  const [showCheckoutModal, setShowCheckoutModal] = useState<boolean>(false);
  const [hasEvService, setHasEvService] = useState<boolean>(false);
  const [hasWashService, setHasWashService] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<'gate' | 'vnpay' | 'vietqr'>('gate');
  const [bookingNote, setBookingNote] = useState<string>('');
  const [isBookingSubmitting, setIsBookingSubmitting] = useState<boolean>(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [startAtLocal, setStartAtLocal] = useState<string>(() =>
    toLocalInput(new Date(Date.now() + 60 * 60 * 1000))
  );
  const [endAtLocal, setEndAtLocal] = useState<string>(() =>
    toLocalInput(new Date(Date.now() + 3 * 60 * 60 * 1000))
  );
  const [quoteFinalAmount, setQuoteFinalAmount] = useState<number | null>(null);

  // UI-13: Mã khuyến mãi (PromotionService thật)
  const [voucherInput, setVoucherInput] = useState<string>('');
  const [appliedVoucher, setAppliedVoucher] = useState<AppliedPromotionDto | null>(null);
  const [promoBusy, setPromoBusy] = useState<boolean>(false);
  const [voucherMessage, setVoucherMessage] = useState<{ text: string; isError: boolean } | null>(null);

  // 8. Modal xác nhận thành công (BookingDetailDto + VietQR thật)
  const [showBookingModal, setShowBookingModal] = useState<boolean>(false);
  const [bookingResult, setBookingResult] = useState<BookingDetailDto | null>(null);
  const [vietQrData, setVietQrData] = useState<VietQrPaymentDto | null>(null);
  const [paymentInitError, setPaymentInitError] = useState<string | null>(null);

  // 8. Refs cho Map & Caches
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  // Caching in-memory để chuyển tầng & bãi xe tức thì (< 1ms)
  const hierarchyCacheRef = useRef<Record<number, ParkingLotHierarchyDto>>({});
  const layoutCacheRef = useRef<Record<number, FloorLayoutDto>>({});

  // ==========================================
  // LIFECYCLE 1: TỰ ĐỘNG ĐỊNH VỊ GPS THẬT KHI VÀO TRANG
  // ==========================================
  const handleUseRealGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsStatusText('Trình duyệt không hỗ trợ Geolocation');
      return;
    }

    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const newCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCoords(newCoords);
        setIsLocatingGps(false);
        setGpsStatusText('Đã định vị GPS chính xác');
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([newCoords.lat, newCoords.lng], 16, { animate: true });
        }
      },
      (err) => {
        console.warn('Geolocation warning:', err.message);
        setIsLocatingGps(false);
        setGpsStatusText('Đang dùng vị trí TP.HCM');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }, []);

  useEffect(() => {
    handleUseRealGps();
  }, [handleUseRealGps]);

  // ==========================================
  // LIFECYCLE 2: FETCH REAL PARKING LOTS TỪ BACKEND API
  // ==========================================
  const fetchParkingLots = useCallback(async () => {
    setIsLoadingLots(true);
    try {
      const data = await parkingApi.search({
        lat: coords.lat,
        lng: coords.lng,
        radiusKm,
        vehicleHeightCm: vehicleHeightFilter > 0 ? vehicleHeightFilter : undefined,
        limit: 30,
      });

      if (data && data.length > 0) {
        const formatted = data.map((l, idx) => ({
          ...l,
          pricePerHour: l.pricePerHour || (idx % 2 === 0 ? 30000 : 25000),
        }));
        setParkingLots(formatted);
        setSelectedLotId((prev) => (formatted.some((l) => l.id === prev) ? prev : formatted[0].id));
      } else {
        setParkingLots([]);
        setSelectedLotId(null);
      }
    } catch (err) {
      console.error('Lỗi khi tải danh sách bãi xe:', err);
      setParkingLots([]);
      setSelectedLotId(null);
    } finally {
      setIsLoadingLots(false);
    }
  }, [coords.lat, coords.lng, radiusKm, vehicleHeightFilter]);

  useEffect(() => {
    fetchParkingLots();
  }, [fetchParkingLots]);

  // ==========================================
  // BUSINESS LOGIC: BỘ XẾP HẠNG "CÒN CHỖ > GẦN NHẤT"
  // ==========================================
  const rankedLots = useMemo(() => {
    return [...parkingLots]
      .filter((lot) => {
        // Lọc theo từ khóa tìm kiếm điểm đến
        if (destinationQuery.trim()) {
          const q = destinationQuery.toLowerCase();
          const matchName = lot.name.toLowerCase().includes(q);
          const matchAddress = lot.address.toLowerCase().includes(q);
          if (!matchName && !matchAddress) return false;
        }
        // Lọc trạm sạc EV
        if (onlyEvCharging) {
          const hasEv = lot.amenities?.some((a) => a.toLowerCase().includes('sạc') || a.toLowerCase().includes('ev'));
          if (!hasEv) return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Rule 1: Bãi còn chỗ xếp trước bãi hết chỗ
        const aHasSlots = a.availableSlots > 0 ? 1 : 0;
        const bHasSlots = b.availableSlots > 0 ? 1 : 0;
        if (aHasSlots !== bHasSlots) {
          return bHasSlots - aHasSlots;
        }
        // Rule 2: Xếp theo khoảng cách gần nhất
        return a.distanceKm - b.distanceKm;
      });
  }, [parkingLots, destinationQuery, onlyEvCharging]);

  // Reset trang về 1 khi thay đổi điều kiện lọc
  useEffect(() => {
    setCurrentPage(1);
  }, [destinationQuery, radiusKm, vehicleHeightFilter, onlyEvCharging]);

  // Phân trang: 3 bãi / trang
  const totalPages = Math.max(1, Math.ceil(rankedLots.length / ITEMS_PER_PAGE));
  const paginatedLots = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return rankedLots.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [rankedLots, currentPage]);

  // Bãi xe đang được chọn hiện tại
  const currentSelectedLot = useMemo(() => {
    if (!selectedLotId) return rankedLots[0] ?? null;
    return rankedLots.find((l) => l.id === selectedLotId) || rankedLots[0] || null;
  }, [rankedLots, selectedLotId]);

  // ==========================================
  // LIFECYCLE 3: TÍCH HỢP BẢN ĐỒ LEAFLET & GOOGLE TILES (LUÔN GIỮ TRONG DOM)
  // ==========================================
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        zoomControl: true,
        attributionControl: true,
        minZoom: 5,
      }).setView([coords.lat, coords.lng], 15);

      // Bổ sung hl=vi&gl=VN để hiển thị tiếng Việt chuẩn (Quần đảo Hoàng Sa, Quần đảo Trường Sa) và ghi nhận bản quyền map
      L.tileLayer('https://{s}.google.com/vt/lyrs=m&hl=vi&gl=VN&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        attribution: '&copy; Google Maps',
      }).addTo(map);

      mapInstanceRef.current = map;
      markersLayerRef.current = L.layerGroup().addTo(map);
      map.on('click', () => setIsBottomCardCollapsed(true));
      map.on('zoomend', () => setMapZoom(map.getZoom()));
    }
  }, [coords.lat, coords.lng]);

  // Vẽ Marker (tự động gom cụm theo khoảng cách pixel khi zoom xa, bung tách khi zoom gần) & Lộ trình
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || !markersLayerRef.current) return;

    markersLayerRef.current.clearLayers();

    // 1. Marker vị trí người dùng
    const userMarkerHtml = `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);font-family:'Be Vietnam Pro',Inter,sans-serif;">
        <div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
          <div style="position:absolute;width:34px;height:34px;border-radius:50%;background:rgba(37,99,235,0.25);"></div>
          <div style="position:relative;width:30px;height:30px;border-radius:50%;background:#2563eb;border:2.5px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.25);display:flex;align-items:center;justify-content:center;color:#ffffff;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.85 7h10.29l1.04 3H5.81l1.04-3zM19 17H5v-4.66l.12-.34h13.77l.11.34V17z"/>
              <circle cx="7.5" cy="14.5" r="1.5"/>
              <circle cx="16.5" cy="14.5" r="1.5"/>
            </svg>
          </div>
        </div>
        <span style="margin-top:3px;padding:2px 8px;border-radius:8px;background:#0f172a;color:#ffffff;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.25);letter-spacing:0.1px;">
          Bạn ở đây
        </span>
      </div>
    `;
    const userIcon = L.divIcon({
      className: 'custom-user-icon',
      html: userMarkerHtml,
      iconSize: [0, 0],
    });
    L.marker([coords.lat, coords.lng], { icon: userIcon, zIndexOffset: 800 }).addTo(markersLayerRef.current);

    // 2. Gom cụm động theo khoảng cách pixel trên màn hình (< 44px) để ghim không bao giờ đè nhau
    const CLUSTER_RADIUS_PX = 44;
    type LotCluster = {
      lots: typeof rankedLots;
      centerPx: L.Point;
    };
    const clusters: LotCluster[] = [];

    rankedLots.forEach((lot) => {
      const pt = map.latLngToLayerPoint([lot.latitude, lot.longitude]);
      const existing = clusters.find((c) => c.centerPx.distanceTo(pt) < CLUSTER_RADIUS_PX);
      if (existing) {
        existing.lots.push(lot);
      } else {
        clusters.push({ lots: [lot], centerPx: pt });
      }
    });

    clusters.forEach((cluster) => {
      if (cluster.lots.length === 1) {
        const lot = cluster.lots[0];
        const isSelected = lot.id === currentSelectedLot?.id;
        const isFull = lot.availableSlots === 0;
        const displayName = formatLotMarkerName(lot.name);

        const pinFill = isSelected ? '#dc2626' : isFull ? '#94a3b8' : '#0284c7';
        const badgeColor = isFull ? '#dc2626' : '#059669';
        const pinScale = isSelected ? 'transform:scale(1.18);' : '';

        const lotMarkerHtml = `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);cursor:pointer;font-family:'Be Vietnam Pro',Inter,sans-serif;transition:transform 0.15s ease;">
            <div style="position:relative;width:32px;height:40px;display:flex;align-items:center;justify-content:center;filter:drop-shadow(0 3px 5px rgba(15,23,42,0.32));${pinScale}">
              <svg width="32" height="40" viewBox="0 0 32 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M16 1C7.716 1 1 7.716 1 16C1 26.5 16 39 16 39C16 39 31 26.5 31 16C31 7.716 24.284 1 16 1Z" fill="${pinFill}" stroke="#ffffff" stroke-width="2"/>
                <circle cx="16" cy="15.5" r="8.5" fill="#ffffff"/>
                <text x="16" y="19.5" text-anchor="middle" fill="${pinFill}" font-size="11.5" font-weight="800" font-family="'Be Vietnam Pro',Inter,sans-serif">P</text>
              </svg>
            </div>
          </div>
        `;
        const lotIcon = L.divIcon({
          className: 'custom-lot-icon',
          html: lotMarkerHtml,
          iconSize: [0, 0],
        });

        const marker = L.marker([lot.latitude, lot.longitude], {
          icon: lotIcon,
          zIndexOffset: isSelected ? 1000 : isFull ? 100 : 500,
        });
        marker.bindTooltip(
          `<div style="font-family:'Be Vietnam Pro',Inter,sans-serif;font-size:11.5px;font-weight:700;color:#0f172a;">${displayName} <span style="color:${badgeColor};font-weight:700;">• ${isFull ? 'Hết chỗ' : `${lot.availableSlots} chỗ trống`}</span></div>`,
          { direction: 'top', offset: [0, -40], opacity: 0.96 },
        );
        marker.on('click', () => setSelectedLotId(lot.id));
        marker.addTo(markersLayerRef.current!);
      } else {
        // Cụm nhiều bãi ở gần nhau -> hiện 1 vòng tròn cluster rõ ràng, bấm vào sẽ zoom sát tách từng ghim
        const avgLat = cluster.lots.reduce((s, l) => s + l.latitude, 0) / cluster.lots.length;
        const avgLng = cluster.lots.reduce((s, l) => s + l.longitude, 0) / cluster.lots.length;
        const totalAvail = cluster.lots.reduce((s, l) => s + l.availableSlots, 0);
        const hasSelected = cluster.lots.some((l) => l.id === currentSelectedLot?.id);
        const mainColor = hasSelected ? '#dc2626' : '#0284c7';
        const ringColor = hasSelected ? 'rgba(220,38,38,0.22)' : 'rgba(2,132,199,0.22)';

        const clusterHtml = `
          <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;font-family:'Be Vietnam Pro',Inter,sans-serif;">
            <div style="position:relative;width:44px;height:44px;border-radius:50%;background:${ringColor};display:flex;align-items:center;justify-content:center;">
              <div style="width:34px;height:34px;border-radius:50%;background:${mainColor};border:2.5px solid #ffffff;color:#ffffff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 10px rgba(15,23,42,0.3);">
                ${cluster.lots.length}
              </div>
              <span style="position:absolute;bottom:-5px;padding:1px 6px;border-radius:999px;background:#059669;color:#ffffff;font-size:9px;font-weight:800;border:1.5px solid #ffffff;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.25);">
                ${totalAvail} trống
              </span>
            </div>
          </div>
        `;
        const clusterIcon = L.divIcon({
          className: 'custom-cluster-icon',
          html: clusterHtml,
          iconSize: [0, 0],
        });

        const tooltipRows = cluster.lots
          .map(
            (l) =>
              `<div style="display:flex;justify-content:space-between;gap:10px;padding:1px 0;">
                <span style="font-weight:${l.id === currentSelectedLot?.id ? 800 : 600};color:${l.id === currentSelectedLot?.id ? '#dc2626' : '#0f172a'};">${formatLotMarkerName(l.name)}</span>
                <span style="color:#059669;font-weight:700;">${l.availableSlots} trống</span>
              </div>`,
          )
          .join('');

        const marker = L.marker([avgLat, avgLng], {
          icon: clusterIcon,
          zIndexOffset: hasSelected ? 1050 : 650,
        });
        marker.bindTooltip(
          `<div style="font-family:'Be Vietnam Pro',Inter,sans-serif;font-size:11px;min-width:170px;">
            <div style="font-size:10px;color:#64748b;font-weight:700;margin-bottom:3px;">${cluster.lots.length} bãi gần nhau (bấm để phóng to)</div>
            ${tooltipRows}
          </div>`,
          { direction: 'top', offset: [0, -24], opacity: 0.98 },
        );
        marker.on('click', () => {
          const clusterBounds = L.latLngBounds(cluster.lots.map((l) => [l.latitude, l.longitude] as [number, number]));
          map.fitBounds(clusterBounds, {
            paddingTopLeft: [80, 80],
            paddingBottomRight: [80, 140],
            maxZoom: 17,
          });
        });
        marker.addTo(markersLayerRef.current!);
      }
    });

    // 3. Vẽ lộ trình dẫn đường từ vị trí người dùng tới bãi đang chọn
    if (currentSelectedLot) {
      L.polyline([[coords.lat, coords.lng], [currentSelectedLot.latitude, currentSelectedLot.longitude]], {
        color: '#3b82f6',
        weight: 8,
        opacity: 0.22,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(markersLayerRef.current);

      L.polyline([[coords.lat, coords.lng], [currentSelectedLot.latitude, currentSelectedLot.longitude]], {
        color: '#2563eb',
        weight: 3.5,
        dashArray: '8, 10',
        opacity: 0.95,
        lineCap: 'round',
        lineJoin: 'round',
      }).addTo(markersLayerRef.current);
    }
  }, [coords, rankedLots, currentSelectedLot, mapZoom]);

  // Camera fitBounds riêng (không chạy lại khi người dùng tự zoom hoặc bấm mở rộng cụm cluster)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (currentSelectedLot) {
      const bounds = L.latLngBounds([
        [coords.lat, coords.lng],
        [currentSelectedLot.latitude, currentSelectedLot.longitude],
      ]);
      map.fitBounds(bounds, {
        paddingTopLeft: [60, 80],
        paddingBottomRight: [60, isBottomCardCollapsed ? 120 : 270],
        maxZoom: 16,
      });
    } else {
      map.setView([coords.lat, coords.lng], 14, { animate: true });
    }
  }, [coords, currentSelectedLot?.id, isBottomCardCollapsed]);

  // Cập nhật kích thước bản đồ khi chuyển tab hoặc đổi kích thước cửa sổ
  useEffect(() => {
    if ((activeViewTab === 'map' || mobileTab === 'map') && mapInstanceRef.current) {
      setTimeout(() => {
        mapInstanceRef.current?.invalidateSize();
      }, 120);
    }
  }, [activeViewTab, rankedLots, mobileTab]);

  // ==========================================
  // LIFECYCLE 4: FETCH CẤU TRÚC TẦNG & SƠ ĐỒ 2D CHUẨN
  // ==========================================
  useEffect(() => {
    if (!currentSelectedLot) return;

    let isMounted = true;
    const lotId = currentSelectedLot.id;

    const loadLotHierarchy = async () => {
      let hierarchy = hierarchyCacheRef.current[lotId];
      if (!hierarchy) {
        try {
          hierarchy = await parkingApi.getLotHierarchy(lotId);
          hierarchyCacheRef.current[lotId] = hierarchy;
        } catch (err) {
          console.warn(`Không lấy được hierarchy bãi ${lotId}:`, err);
        }
      }

      if (!isMounted) return;

      if (hierarchy && hierarchy.zones?.length > 0) {
        const floors = hierarchy.zones.flatMap((z) =>
          z.floors.map((f) => ({
            id: f.id,
            name: f.name,
            level: f.level,
            zoneName: z.name,
            slots: f.slots,
          }))
        );

        if (floors.length > 0) {
          setAvailableFloors(floors);
          setSelectedFloorId(floors[0].id);
          return;
        }
      }

      const defaultFloors = [
        { id: lotId * 100 + 1, name: 'Hầm B1', level: -1, zoneName: 'Khu A' },
        { id: lotId * 100 + 2, name: 'Hầm B2', level: -2, zoneName: 'Khu A' },
      ];
      setAvailableFloors(defaultFloors);
      setSelectedFloorId(defaultFloors[0].id);
    };

    void loadLotHierarchy();

    return () => {
      isMounted = false;
    };
  }, [currentSelectedLot]);

  // Reset slot đã chọn khi đổi tầng hoặc đổi bãi
  useEffect(() => {
    setSelectedSlotCode(null);
  }, [selectedFloorId, currentSelectedLot]);

  // Tải Layout 2D của tầng được chọn (kèm in-memory cache để tức thì 0ms)
  useEffect(() => {
    if (activeViewTab !== 'layout2d' || !selectedFloorId) return;

    // 1. Kiểm tra cache -> Nếu có, hiển thị tức thì không cần đợi mạng
    if (layoutCacheRef.current[selectedFloorId]) {
      setFloorLayout(layoutCacheRef.current[selectedFloorId]);
      setIsLoadingLayout(false);
      return;
    }

    let isMounted = true;
    const fetchFloorLayout = async () => {
      setIsLoadingLayout(true);
      try {
        const layoutData = await parkingApi.getFloorLayout(selectedFloorId);
        // Chỉ dùng bản vẽ từ server nếu đã xuất bản và có đầy đủ hạ tầng mặt bằng (làn đường / cổng vào / cổng ra)
        const hasFullPublishedLayout =
          Boolean(layoutData?.isPublished) &&
          Boolean(layoutData?.cells?.some((c) => c.type === 'road' || c.type === 'entry' || c.type === 'exit'));

        if (isMounted && hasFullPublishedLayout && layoutData) {
          layoutCacheRef.current[selectedFloorId] = layoutData;
          setFloorLayout(layoutData);
          setIsLoadingLayout(false);
          return;
        }
      } catch {
        // Fallback nhẹ nhàng nếu tầng chưa xuất bản bản vẽ
      }

      if (isMounted) {
        const currentFloor = availableFloors.find((f) => f.id === selectedFloorId);
        // Đảm bảo số lượng slot trên sơ đồ 2D khớp tương ứng với tổng quy mô của bãi
        const targetSlots = Math.max(currentSelectedLot?.totalSlots || 60, currentFloor?.slots?.length || 0);

        const fallback = generateFallbackMatrix({
          targetSlots,
          floorId: selectedFloorId,
          floorName: currentFloor?.name || 'Tầng hầm',
          floorLevel: currentFloor?.level ?? 0,
          availableSlots: currentSelectedLot?.availableSlots,
          existingSlots: currentFloor?.slots || [],
        });

        layoutCacheRef.current[selectedFloorId] = fallback;
        setFloorLayout(fallback);
        setIsLoadingLayout(false);
      }
    };

    void fetchFloorLayout();

    return () => {
      isMounted = false;
    };
  }, [selectedFloorId, activeViewTab, availableFloors, currentSelectedLot]);

  // ==========================================
  // EVENT HANDLERS
  // ==========================================
  const handleOpenGoogleMapsDirections = (destLat: number, destLng: number) => {
    const url = `https://www.google.com/maps/dir/?api=1&origin=${coords.lat},${coords.lng}&destination=${destLat},${destLng}&travelmode=driving`;
    window.open(url, '_blank');
  };

  const handleSlotStateChanged = useCallback(
    (event: SlotStateChangedEvent) => {
      let affectedCode: string | null = null;
      setAvailableFloors((prev) =>
        prev.map((fl) => ({
          ...fl,
          slots: fl.slots?.map((s) => {
            if (s.id === event.slotId) {
              affectedCode = s.code;
              return { ...s, state: event.newState };
            }
            return s;
          }),
        }))
      );

      const currentFloor = availableFloors.find((f) => f.id === selectedFloorId);
      if (!affectedCode && currentFloor?.slots) {
        const found = currentFloor.slots.find((s) => s.id === event.slotId);
        if (found) affectedCode = found.code;
      }
      if (!affectedCode) return;

      setFloorLayout((prev) => {
        if (!prev) return prev;
        const nextCells = prev.cells.map((c) =>
          c.type === 'slot' && c.code === affectedCode ? { ...c, state: event.newState } : c
        );
        if (selectedFloorId && layoutCacheRef.current[selectedFloorId]) {
          layoutCacheRef.current[selectedFloorId] = { ...prev, cells: nextCells };
        }

        if (event.newState !== 'Available' && selectedSlotCode === affectedCode) {
          const takenCell = nextCells.find((c) => c.type === 'slot' && c.code === affectedCode);
          const availCells = nextCells.filter((c) => c.type === 'slot' && c.state === 'Available' && c.code);
          if (availCells.length > 0 && takenCell) {
            availCells.sort((a, b) => {
              const distA = (a.x - takenCell.x) ** 2 + (a.y - takenCell.y) ** 2;
              const distB = (b.x - takenCell.x) ** 2 + (b.y - takenCell.y) ** 2;
              return distA - distB;
            });
            const nearest = availCells[0];
            setSelectedSlotCode(nearest.code ?? null);
            setHasEvService(nearest.slotType === 'EVCharging');
            setSlotConflictNotice(
              `Ô ${affectedCode} vừa được khách khác đặt — hệ thống đã tự động chuyển bạn sang ô trống gần nhất: ${nearest.code}.`
            );
          } else {
            setSelectedSlotCode(null);
            setSlotConflictNotice(`Ô ${affectedCode} vừa được khách khác đặt và tầng này hiện không còn ô trống.`);
          }
        }
        return { ...prev, cells: nextCells };
      });
    },
    [availableFloors, selectedFloorId, selectedSlotCode]
  );

  useParkingHub(selectedLotId ?? 0, undefined, undefined, handleSlotStateChanged);

  const handleSlotClick = (cell: LayoutCellDto) => {
    if (cell.type !== 'slot') return;
    if (cell.state === 'Occupied') {
      alert(`Ô ${cell.code} hiện đã có xe đang đỗ. Vui lòng chọn ô màu xanh.`);
      return;
    }
    if (cell.state === 'Reserved') {
      alert(`Ô ${cell.code} đang được giữ chỗ.`);
      return;
    }
    setSelectedSlotCode(cell.code ?? null);
    if (cell.slotType === 'EVCharging') {
      setHasEvService(true);
    }
  };

  const activeCar = vehicles.find((v) => v.isDefault) || vehicles[0];
  const vehicleTypeStr = String(activeCar?.vehicleType || 'Sedan');

  useEffect(() => {
    if (vehicles.length === 0) {
      void dispatch(fetchVehicles(userId));
    }
  }, [dispatch, userId, vehicles.length]);

  const durationHours = Math.max(
    1,
    Math.ceil((new Date(endAtLocal).getTime() - new Date(startAtLocal).getTime()) / 3600000)
  );

  useEffect(() => {
    if (!showCheckoutModal || !currentSelectedLot || !startAtLocal || !endAtLocal) return;
    if (new Date(endAtLocal).getTime() <= new Date(startAtLocal).getTime()) return;
    let cancelled = false;
    bookingApi
      .getQuote(
        currentSelectedLot.id,
        vehicleTypeStr,
        new Date(startAtLocal).toISOString(),
        new Date(endAtLocal).toISOString()
      )
      .then((q) => {
        if (!cancelled) setQuoteFinalAmount(q.finalAmount);
      })
      .catch(() => {
        if (!cancelled) setQuoteFinalAmount(null);
      });
    return () => {
      cancelled = true;
    };
  }, [showCheckoutModal, currentSelectedLot, startAtLocal, endAtLocal, vehicleTypeStr]);

  const baseParkingFee = quoteFinalAmount ?? (currentSelectedLot?.pricePerHour || 30000) * durationHours;
  const evFee = hasEvService ? 50000 : 0;
  const washFee = hasWashService ? 80000 : 0;
  const subTotalAmount = Math.max(0, baseParkingFee + evFee + washFee);
  const voucherDiscount = appliedVoucher ? appliedVoucher.discountAmount : 0;
  const totalAmount = Math.max(0, subTotalAmount - voucherDiscount);

  // UI-13: Áp dụng mã khuyến mãi thật qua PaymentService (POST /api/v1/promotions/apply)
  const handleApplyVoucher = async () => {
    if (!currentSelectedLot) return;
    const code = voucherInput.trim().toUpperCase();
    if (!code) {
      setVoucherMessage({ text: 'Vui lòng nhập mã khuyến mãi', isError: true });
      return;
    }
    setPromoBusy(true);
    setVoucherMessage(null);
    try {
      const applied = await paymentApi.applyPromotion({
        code,
        parkingLotId: currentSelectedLot.id,
        originalAmount: subTotalAmount,
      });
      setAppliedVoucher(applied);
      setVoucherMessage({
        text: `Áp dụng thành công mã ${applied.code} (-${applied.discountAmount.toLocaleString('vi-VN')} đ)`,
        isError: false,
      });
    } catch (err) {
      const axiosErr = err as { response?: { data?: { detail?: string; title?: string } } };
      setAppliedVoucher(null);
      setVoucherMessage({
        text:
          axiosErr?.response?.data?.detail ||
          axiosErr?.response?.data?.title ||
          (err instanceof Error && err.message) ||
          'Mã không tồn tại hoặc đã hết lượt áp dụng',
        isError: true,
      });
    } finally {
      setPromoBusy(false);
    }
  };

  const handleOpenCheckout = () => {
    if (!selectedSlotCode) {
      alert('Vui lòng chọn 1 vị trí ô đỗ trên sơ đồ.');
      return;
    }
    setBookingError(null);
    setPaymentInitError(null);
    setVietQrData(null);
    setShowCheckoutModal(true);
  };

  const handleConfirmCheckout = async () => {
    if (!currentSelectedLot || !selectedSlotCode) return;
    setBookingError(null);
    setPaymentInitError(null);
    setVietQrData(null);

    if (!activeCar) {
      setBookingError('Vui lòng thêm xe của bạn trong mục "Xe của tôi" trước khi đặt chỗ.');
      return;
    }
    if (new Date(endAtLocal).getTime() <= new Date(startAtLocal).getTime()) {
      setBookingError('Giờ ra dự kiến phải sau giờ vào dự kiến.');
      return;
    }

    setIsBookingSubmitting(true);
    const activeFloor = availableFloors.find((f) => f.id === selectedFloorId);
    const selectedSlotObj = activeFloor?.slots?.find((s) => s.code === selectedSlotCode);

    try {
      let ownerProfileId = 0;
      try {
        const lotDetail = await parkingApi.getById(currentSelectedLot.id);
        ownerProfileId = lotDetail.ownerProfileId ?? 0;
      } catch {
        ownerProfileId = 0;
      }

      const result = await bookingApi.createBooking({
        userId,
        vehicleId: activeCar.id,
        plateNumber: activeCar.plateNumber,
        vehicleType: vehicleTypeStr,
        parkingLotId: currentSelectedLot.id,
        ownerProfileId,
        parkingLotName: currentSelectedLot.name,
        slotId: selectedSlotObj?.id ?? null,
        slotCode: selectedSlotCode,
        allocationMode: 'Dynamic',
        startAtUtc: new Date(startAtLocal).toISOString(),
        endAtUtc: new Date(endAtLocal).toISOString(),
        totalAmount,
        promotionCode: appliedVoucher?.code ?? null,
        requiresOwnerApproval: false,
        payAtGate: paymentMethod === 'gate',
      });
      setBookingResult(result);
      if (selectedSlotObj) {
        setFloorLayout((prev) =>
          prev
            ? {
                ...prev,
                cells: prev.cells.map((c) =>
                  c.type === 'slot' && c.code === selectedSlotObj.code ? { ...c, state: 'Reserved' } : c
                ),
              }
            : prev
        );
      }

      // 1. Kích hoạt SignalR real-time qua NotificationService (port 5106 / Gateway 5000)
      try {
        await dispatch(
          sendBookingConfirmedNotification({
            userId,
            parkingLotName: result.parkingLotName || currentSelectedLot.name,
            slotCode: result.slotCode || selectedSlotCode,
            floor: activeFloor?.name || 'Tầng hầm',
            bookingCode: result.code,
          })
        ).unwrap();
      } catch (err) {
        console.warn('SignalR notification dispatch warning:', err);
      }

      // 2. Khởi tạo thanh toán sandbox thật nếu chọn VNPAY hoặc VietQR
      if (paymentMethod === 'vnpay') {
        try {
          const vnpay = await paymentApi.createVnpayPayment({
            bookingId: result.id,
            bookingCode: result.code,
            parkingLotId: currentSelectedLot.id,
            ownerProfileId,
            userId,
            amount: totalAmount,
          });
          window.location.href = vnpay.paymentUrl;
          return;
        } catch (payErr) {
          const axiosErr = payErr as { response?: { data?: { detail?: string; title?: string } } };
          setPaymentInitError(
            axiosErr?.response?.data?.detail ||
              axiosErr?.response?.data?.title ||
              (payErr instanceof Error && payErr.message) ||
              'Đã tạo booking nhưng chưa khởi tạo được cổng VNPAY — bạn có thể thanh toán lại từ Lịch sử đặt chỗ.'
          );
        }
      } else if (paymentMethod === 'vietqr') {
        try {
          const qr = await paymentApi.createVietQrPayment({
            bookingId: result.id,
            bookingCode: result.code,
            parkingLotId: currentSelectedLot.id,
            ownerProfileId,
            userId,
            amount: totalAmount,
            bankBin: '970436',
            bankAccountNumber: '1012345678',
            bankAccountName: 'PARKMASTER VIETNAM',
          });
          setVietQrData(qr);
        } catch (payErr) {
          const axiosErr = payErr as { response?: { data?: { detail?: string; title?: string } } };
          setPaymentInitError(
            axiosErr?.response?.data?.detail ||
              axiosErr?.response?.data?.title ||
              (payErr instanceof Error && payErr.message) ||
              'Đã tạo booking nhưng chưa tạo được mã VietQR.'
          );
        }
      }

      setShowCheckoutModal(false);
      setShowBookingModal(true);
    } catch (err) {
      const axiosErr = err as { response?: { data?: { detail?: string; title?: string } } };
      setBookingError(
        axiosErr?.response?.data?.detail ||
          axiosErr?.response?.data?.title ||
          (err instanceof Error && err.message) ||
          'Không tạo được booking — vui lòng thử lại sau.'
      );
    } finally {
      setIsBookingSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col md:flex-row w-full h-[calc(100vh-64px)] bg-slate-100 overflow-hidden font-sans text-slate-800 antialiased">
      {/* ======================================================== */}
      {/* CỘT TRÁI: SIDEBAR BỘ LỌC GỌN GÀNG & DANH SÁCH BÃI XE PHÂN TRANG */}
      {/* ======================================================== */}
      <aside
        className={`w-full md:w-[380px] lg:w-[410px] bg-white border-r border-slate-200 flex-col shrink-0 h-full shadow-xs z-20 ${
          mobileTab === 'list' ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Header gọn gàng kèm nút định vị GPS */}
        <div className="p-3.5 border-b border-slate-200 bg-slate-50/70 shrink-0">
          {/* Mobile Switcher (Chuyển nhanh Danh sách <-> Bản đồ) */}
          <div className="flex md:hidden items-center gap-1 p-1 bg-slate-200/80 rounded-xl mb-2.5">
            <button
              type="button"
              onClick={() => setMobileTab('list')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileTab === 'list'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">list_alt</span>
              <span>Danh sách ({parkingLots.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileTab('map')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileTab === 'map'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">map</span>
              <span>Bản đồ</span>
            </button>
          </div>

          <div className="flex items-center justify-between mb-1">
            <h1 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse"></span>
              Smart Parking Finder
            </h1>
            <button
              type="button"
              onClick={handleUseRealGps}
              disabled={isLocatingGps}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md border border-blue-200 transition-colors cursor-pointer"
              title="Lấy lại vị trí GPS hiện tại"
            >
              <span className={`material-symbols-outlined text-[14px] ${isLocatingGps ? 'animate-spin' : ''}`}>
                {isLocatingGps ? 'progress_activity' : 'my_location'}
              </span>
              <span>{isLocatingGps ? 'Đang định vị...' : 'Vị trí của tôi'}</span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            <span>{gpsStatusText}</span>
          </p>
        </div>

        {/* Khối Bộ lọc gọn gàng (Tiết kiệm diện tích) */}
        <div className="p-3 space-y-2.5 border-b border-slate-200 bg-white shrink-0">
          {/* Ô tìm kiếm theo tên hoặc địa chỉ */}
          <div className="relative">
            <span className="material-symbols-outlined absolute left-2.5 top-2.5 text-slate-400 text-[18px]">
              search
            </span>
            <input
              type="text"
              value={destinationQuery}
              onChange={(e) => setDestinationQuery(e.target.value)}
              placeholder="Tìm theo tên bãi hoặc địa chỉ điểm đến..."
              className="w-full text-xs font-medium pl-8 pr-8 py-2 border border-slate-300 rounded-xl bg-slate-50/50 focus:bg-white text-slate-800 placeholder-slate-400 focus:outline-hidden focus:ring-2 focus:ring-blue-500 transition-all"
            />
            {destinationQuery && (
              <button
                type="button"
                onClick={() => setDestinationQuery('')}
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>

          {/* Hàng lọc nhanh: Bán kính & Chiều cao xe */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block mb-1">
                Bán kính tìm kiếm
              </label>
              <select
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="w-full text-xs font-medium border border-slate-300 rounded-lg py-1.5 px-2 bg-slate-50 text-slate-800 focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value={1}>1 km (Rất gần)</option>
                <option value={2}>2 km (Cực gần)</option>
                <option value={3}>3 km (Tiêu chuẩn)</option>
                <option value={5}>5 km (Mở rộng)</option>
                <option value={10}>10 km (Bao quát)</option>
                <option value={20}>20 km (Toàn thành phố)</option>
              </select>
            </div>

            <div>
              <label className="text-[10px] uppercase font-bold tracking-wider text-slate-500 block mb-1">
                Chiều cao xe
              </label>
              <select
                value={vehicleHeightFilter}
                onChange={(e) => setVehicleHeightFilter(Number(e.target.value))}
                className="w-full text-xs font-medium border border-slate-300 rounded-lg py-1.5 px-2 bg-slate-50 text-slate-800 focus:ring-2 focus:ring-blue-500 cursor-pointer"
              >
                <option value={0}>Tất cả loại xe</option>
                <option value={190}>Sedan (&lt; 1.9m)</option>
                <option value={210}>SUV / Crossover (&lt; 2.1m)</option>
                <option value={250}>Bán tải (&lt; 2.5m)</option>
              </select>
            </div>
          </div>

          {/* Hàng tuỳ chọn EV & Nút đặt lại */}
          <div className="flex items-center justify-between pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyEvCharging}
                onChange={(e) => setOnlyEvCharging(e.target.checked)}
                className="w-3.5 h-3.5 text-blue-600 rounded border-slate-300 focus:ring-blue-500 cursor-pointer"
              />
              <span className="text-xs font-semibold text-slate-700 flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-amber-500">bolt</span> Có trạm sạc EV
              </span>
            </label>

            {(destinationQuery || radiusKm !== 5 || vehicleHeightFilter !== 0 || onlyEvCharging) && (
              <button
                type="button"
                onClick={() => {
                  setDestinationQuery('');
                  setRadiusKm(5);
                  setVehicleHeightFilter(0);
                  setOnlyEvCharging(false);
                }}
                className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        </div>

        {/* Tiêu đề danh sách kết quả */}
        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <span className="text-xs font-bold text-slate-800">
            KẾT QUẢ ({rankedLots.length} BÃI ĐỖ)
          </span>
          <span className="text-[10px] font-semibold text-blue-700 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
            Ưu tiên: Còn chỗ &gt; Gần nhất
          </span>
        </div>

        {/* Danh sách bãi xe Phân trang (3 bãi/trang, vừa khít màn hình) */}
        <div className="flex-1 p-3 flex flex-col justify-between overflow-hidden">
          {isLoadingLots ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-6 space-y-2">
              <span className="material-symbols-outlined text-[32px] text-blue-600 animate-spin">
                progress_activity
              </span>
              <p className="text-xs text-slate-500">Đang tìm kiếm bãi xe trong hệ thống...</p>
            </div>
          ) : rankedLots.length === 0 ? (
            /* Empty State thông minh: Báo đúng nguyên nhân và có nút cứu cánh 1-click */
            <div className="flex-1 flex flex-col items-center justify-center text-center p-5 space-y-2.5 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              <span className="material-symbols-outlined text-[36px] text-amber-500">
                {vehicleHeightFilter > 0 ? 'height' : onlyEvCharging ? 'bolt' : destinationQuery ? 'search_off' : 'location_off'}
              </span>
              <p className="text-xs font-bold text-slate-800">
                {vehicleHeightFilter > 0
                  ? 'Xe vượt quá chiều cao trần'
                  : onlyEvCharging
                  ? 'Chưa có bãi có trạm sạc EV'
                  : destinationQuery
                  ? 'Không tìm thấy địa điểm này'
                  : 'Chưa có bãi đỗ trong bán kính này'}
              </p>
              <p className="text-[11px] text-slate-500 max-w-[260px] leading-relaxed">
                {vehicleHeightFilter > 0
                  ? `Xe quá khổ (> ${(vehicleHeightFilter / 100).toFixed(1)}m) không vừa các hầm tiêu chuẩn (thường ≤ 2.1m).`
                  : onlyEvCharging
                  ? `Hiện chưa có bãi nào tích hợp trạm sạc điện EV trong bán kính ${radiusKm} km.`
                  : destinationQuery
                  ? `Hãy thử tìm kiếm với từ khóa khác hoặc xóa bộ lọc tìm kiếm.`
                  : `Không có bãi đỗ nào đang hoạt động trong phạm vi ${radiusKm} km từ vị trí của bạn.`}
              </p>
              <div className="flex flex-col gap-1.5 w-full max-w-[220px] pt-1">
                {vehicleHeightFilter > 0 && (
                  <button
                    type="button"
                    onClick={() => setVehicleHeightFilter(0)}
                    className="w-full px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
                  >
                    Đặt lại chiều cao (Tất cả xe)
                  </button>
                )}
                {onlyEvCharging && (
                  <button
                    type="button"
                    onClick={() => setOnlyEvCharging(false)}
                    className="w-full px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
                  >
                    Bỏ lọc sạc EV
                  </button>
                )}
                {destinationQuery && (
                  <button
                    type="button"
                    onClick={() => setDestinationQuery('')}
                    className="w-full px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
                  >
                    Xóa từ khóa tìm kiếm
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setRadiusKm(10);
                    setVehicleHeightFilter(0);
                    setOnlyEvCharging(false);
                    setDestinationQuery('');
                  }}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Đặt lại tất cả bộ lọc
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {paginatedLots.map((lot) => {
                const isSelected = lot.id === currentSelectedLot?.id;
                const isFull = lot.availableSlots === 0;
                const isAlmostFull = lot.availableSlots > 0 && lot.availableSlots <= 5;
                const hasEv = lot.amenities?.some((a) => a.toLowerCase().includes('sạc') || a.toLowerCase().includes('ev'));

                return (
                  <div
                    key={lot.id}
                    onClick={() => {
                      setSelectedLotId(lot.id);
                      setMobileTab('map');
                    }}
                    className={`p-3 rounded-xl border transition-all cursor-pointer relative bg-white ${
                      isSelected
                        ? 'border-blue-600 border-l-4 border-l-blue-600 bg-blue-50/40 ring-1 ring-blue-500/20 shadow-sm'
                        : 'border-slate-200 hover:border-slate-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isSelected && (
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0"></span>
                        )}
                        <h3 className="text-xs font-bold text-slate-900 leading-snug truncate">
                          {lot.name}
                        </h3>
                      </div>
                      {isFull ? (
                        <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                          HẾT CHỖ
                        </span>
                      ) : isAlmostFull ? (
                        <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
                          Chỉ còn {lot.availableSlots} chỗ
                        </span>
                      ) : (
                        <span className="shrink-0 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Trống {lot.availableSlots}/{lot.totalSlots}
                        </span>
                      )}
                    </div>

                    <p className="text-[11px] text-slate-500 line-clamp-1 mb-2">
                      {lot.address}
                    </p>

                    <div className="flex items-center justify-between text-[11px] font-medium text-slate-600 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 flex items-center gap-0.5">
                          <span className="material-symbols-outlined text-[14px] text-blue-600">near_me</span>
                          {lot.distanceKm < 1
                            ? `${Math.round(lot.distanceKm * 1000)}m`
                            : `${lot.distanceKm.toFixed(1)}km`}
                        </span>
                        <span className="text-slate-300">•</span>
                        <span className="flex items-center gap-0.5">
                          <span className="material-symbols-outlined text-[13px] text-slate-400">directions_car</span>
                          ~{lot.estimatedTravelTimeMinutes || Math.max(1, Math.round(lot.distanceKm * 3))} ph
                        </span>
                        {hasEv && (
                          <>
                            <span className="text-slate-300">•</span>
                            <span className="text-[9.5px] font-bold text-amber-600 bg-amber-50 px-1 py-0.2 rounded border border-amber-200 flex items-center gap-0.5">
                              <span className="material-symbols-outlined text-[11px]">bolt</span> EV
                            </span>
                          </>
                        )}
                      </div>

                      <span className="font-extrabold text-blue-700">
                        {(lot.pricePerHour ?? 30000).toLocaleString('vi-VN')} đ/h
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Thanh phân trang Pagination dưới đáy */}
          {rankedLots.length > 0 && (
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between mt-auto shrink-0">
              <span className="text-[11px] text-slate-500">
                Trang <strong className="text-slate-800">{currentPage}</strong> / {totalPages} ({rankedLots.length} bãi)
              </span>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => {
                    const prev = Math.max(1, currentPage - 1);
                    setCurrentPage(prev);
                    const nextLot = rankedLots[(prev - 1) * ITEMS_PER_PAGE];
                    if (nextLot) setSelectedLotId(nextLot.id);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-0.5 text-slate-700 shadow-2xs cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[14px]">chevron_left</span>
                  <span>Trước</span>
                </button>

                <button
                  type="button"
                  disabled={currentPage >= totalPages}
                  onClick={() => {
                    const next = Math.min(totalPages, currentPage + 1);
                    setCurrentPage(next);
                    const nextLot = rankedLots[(next - 1) * ITEMS_PER_PAGE];
                    if (nextLot) setSelectedLotId(nextLot.id);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-0.5 text-slate-700 shadow-2xs cursor-pointer"
                >
                  <span>Sau</span>
                  <span className="material-symbols-outlined text-[14px]">chevron_right</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* ======================================================== */}
      {/* CỘT PHẢI: WORKSPACE TƯƠNG TÁC (MAP VIEW & 2D MATRIX VIEW) */}
      {/* KHÔNG BAO GIỜ UNMOUNT BẢN ĐỒ ĐỂ TRÁNH LỖI MÀN HÌNH TRẮNG */}
      {/* ======================================================== */}
      <main
        className={`flex-1 flex-col h-full bg-slate-50 overflow-hidden relative ${
          mobileTab === 'map' ? 'flex' : 'hidden md:flex'
        }`}
      >
        {/* Top Header của Main Workspace */}
        <header className="p-3.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0 shadow-2xs z-10">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileTab('list')}
              className="md:hidden flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer shrink-0"
              title="Quay lại danh sách bãi"
            >
              <span className="material-symbols-outlined text-[16px]">arrow_back</span>
              <span>Danh sách</span>
            </button>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-xs sm:text-sm shrink-0">
              P
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                {currentSelectedLot ? currentSelectedLot.name : 'Bản đồ bãi đỗ xe'}
              </h2>
              <p className="text-[11px] text-slate-500 truncate flex items-center gap-2">
                <span>{currentSelectedLot ? currentSelectedLot.address : 'Khám phá các điểm đỗ quanh bạn'}</span>
                <span>•</span>
                <span className={`font-semibold ${currentSelectedLot?.availableSlots ? 'text-emerald-700' : 'text-slate-500'}`}>
                  {currentSelectedLot
                    ? currentSelectedLot.availableSlots > 0
                      ? `Đang có ${currentSelectedLot.availableSlots} chỗ trống khả dụng`
                      : 'Bãi hiện đã kín chỗ'
                    : 'Chưa có bãi phù hợp với bộ lọc hiện tại'}
                </span>
              </p>
            </div>
          </div>

          {/* Toggle View: Ban do vs So do 2D */}
          <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setActiveViewTab('map')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-1.5 cursor-pointer ${
                activeViewTab === 'map'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">map</span>
              <span>Bản đồ &amp; Dẫn đường</span>
            </button>

            <button
              type="button"
              disabled={!currentSelectedLot}
              onClick={() => currentSelectedLot && setActiveViewTab('layout2d')}
              className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all flex items-center gap-1.5 ${
                !currentSelectedLot
                  ? 'text-slate-400 cursor-not-allowed opacity-60'
                  : activeViewTab === 'layout2d'
                  ? 'bg-white text-blue-700 shadow-xs cursor-pointer'
                  : 'text-slate-600 hover:text-slate-900 cursor-pointer'
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">grid_view</span>
              <span>Sơ đồ 2D ô đỗ</span>
            </button>
          </div>
        </header>

        {/* View 1: Bản đồ & Dẫn đường (Leaflet Map - Luôn luôn duy trì trong DOM) */}
        <div className={`flex-1 relative flex flex-col p-3 overflow-hidden ${activeViewTab === 'map' ? 'block' : 'hidden'}`}>
          <div className="w-full h-full rounded-2xl overflow-hidden relative shadow-sm border border-slate-200">
            <div ref={mapContainerRef} className="w-full h-full z-0" />

            {/* Quick Map Controls (Nút góc trên bên phải) */}
            <div className="absolute top-3 right-3 z-500 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  if (mapInstanceRef.current) {
                    mapInstanceRef.current.setView([coords.lat, coords.lng], 16, { animate: true });
                  }
                }}
                title="Quay lại vị trí của bạn"
                className="w-9 h-9 bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-slate-200 flex items-center justify-center text-slate-700 hover:text-blue-600 hover:bg-white transition-all active:scale-95 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[19px]">my_location</span>
              </button>
              {currentSelectedLot && (
                <button
                  type="button"
                  onClick={() => {
                    if (mapInstanceRef.current && currentSelectedLot) {
                      const bounds = L.latLngBounds([
                        [coords.lat, coords.lng],
                        [currentSelectedLot.latitude, currentSelectedLot.longitude],
                      ]);
                      mapInstanceRef.current.fitBounds(bounds, { padding: [60, 60], maxZoom: 16 });
                    }
                  }}
                  title="Xem toàn bộ cung đường đi"
                  className="w-9 h-9 bg-white/95 backdrop-blur-md rounded-xl shadow-md border border-slate-200 flex items-center justify-center text-slate-700 hover:text-blue-600 hover:bg-white transition-all active:scale-95 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[19px]">route</span>
                </button>
              )}
            </div>

            {/* Thông báo nổi trên bản đồ khi 0 kết quả (Floating Banner) */}
            {!currentSelectedLot && (
              <div className="absolute top-4 left-1/2 -translate-x-1/2 z-500 bg-white/95 backdrop-blur-md px-4 py-2.5 rounded-2xl shadow-xl border border-amber-200/90 flex items-center gap-2.5 text-xs text-slate-800 animate-fade-in max-w-lg">
                <span className="material-symbols-outlined text-amber-500 text-[20px] shrink-0">info</span>
                <span className="truncate">
                  {vehicleHeightFilter > 0
                    ? `Không có bãi đỗ nào nhận xe cao trên ${(vehicleHeightFilter / 100).toFixed(1)}m quanh khu vực này.`
                    : destinationQuery
                    ? `Không tìm thấy bãi đỗ nào khớp với "${destinationQuery}".`
                    : onlyEvCharging
                    ? `Không có bãi nào có trạm sạc EV trong bán kính ${radiusKm}km.`
                    : `Không tìm thấy bãi đỗ khả dụng trong bán kính ${radiusKm}km.`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setVehicleHeightFilter(0);
                    setDestinationQuery('');
                    setOnlyEvCharging(false);
                    setRadiusKm(10);
                  }}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] transition-colors cursor-pointer"
                >
                  Bỏ lọc
                </button>
              </div>
            )}

            {/* Floating Action Box (Overlay chỉ đường & Chi tiết bãi) khi có bãi chọn */}
            {currentSelectedLot && (
              <div className="absolute bottom-20 md:bottom-4 left-3 right-3 md:left-6 md:right-auto md:w-[460px] z-500 transition-all duration-200">
                {isBottomCardCollapsed ? (
                  <div className="bg-white/95 backdrop-blur-md rounded-2xl px-4 py-2.5 shadow-xl border border-slate-200/90 flex items-center justify-between gap-3">
                    <div
                      className="flex items-center gap-2.5 min-w-0 cursor-pointer"
                      onClick={() => setIsBottomCardCollapsed(false)}
                    >
                      <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center font-black text-xs shrink-0">
                        P
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {formatLotMarkerName(currentSelectedLot.name)}
                        </p>
                        <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                          <span className="text-blue-600 font-semibold">{currentSelectedLot.distanceKm} km</span>
                          <span>•</span>
                          <span className="text-emerald-700 font-semibold">{currentSelectedLot.availableSlots} chỗ trống</span>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenGoogleMapsDirections(currentSelectedLot.latitude, currentSelectedLot.longitude)}
                        className="px-2.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition-all shadow-xs cursor-pointer active:scale-95 flex items-center gap-1"
                        title="Chỉ đường trên Google Maps"
                      >
                        <span className="material-symbols-outlined text-[15px]">navigation</span>
                        <span className="hidden sm:inline">Chỉ đường</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveViewTab('layout2d')}
                        className="px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-all shadow-xs cursor-pointer active:scale-95 flex items-center gap-1"
                        title="Xem sơ đồ 2D bãi"
                      >
                        <span className="material-symbols-outlined text-[15px]">grid_view</span>
                        <span className="hidden sm:inline">Sơ đồ 2D</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsBottomCardCollapsed(false)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-all cursor-pointer active:scale-95"
                        title="Mở rộng chi tiết"
                      >
                        <span className="material-symbols-outlined text-[17px]">expand_less</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-white/95 backdrop-blur-md rounded-2xl p-4 shadow-xl border border-slate-200/90">
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 mb-0.5">
                          <h4 className="text-xs font-bold text-slate-900 truncate">
                            {currentSelectedLot.name}
                          </h4>
                          {currentSelectedLot.amenities?.some((a) => a.toLowerCase().includes('sạc') || a.toLowerCase().includes('ev')) && (
                            <span className="px-1.5 py-0.2 text-[9.5px] font-bold bg-amber-50 text-amber-700 border border-amber-200 rounded-md shrink-0 flex items-center gap-0.5">
                              <span className="material-symbols-outlined text-[11px]">bolt</span> EV
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 line-clamp-1">
                          {currentSelectedLot.address}
                        </p>
                        <div className="flex items-center gap-2.5 mt-1.5 text-[11px]">
                          <span className="font-bold text-slate-800 flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-[14px] text-blue-600">near_me</span>
                            {currentSelectedLot.distanceKm} km
                          </span>
                          <span className="text-slate-300">•</span>
                          <span className="text-slate-600 flex items-center gap-0.5">
                            <span className="material-symbols-outlined text-[14px] text-slate-500">directions_car</span>
                            ~{currentSelectedLot.estimatedTravelTimeMinutes} phút
                          </span>
                          <span className="text-slate-300">•</span>
                          <span className="font-extrabold text-blue-700">
                            {(currentSelectedLot.pricePerHour ?? 30000).toLocaleString('vi-VN')} đ/h
                          </span>
                        </div>

                        {/* UI-07: Chi tiết bãi đỗ (Giờ mở cửa, Chiều cao tối đa, Tiện ích) */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[10.5px]">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-semibold border border-emerald-200">
                            <span className="material-symbols-outlined text-[12px]">schedule</span>
                            {currentSelectedLot.isOpenNow ? 'Mở cửa 24/7' : '06:00 - 23:00'}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                            <span className="material-symbols-outlined text-[12px] text-slate-500">height</span>
                            Cao tối đa: {currentSelectedLot.maxHeightCm ? `${(currentSelectedLot.maxHeightCm / 100).toFixed(1)}m` : '2.2m'}
                          </span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                            <span className="material-symbols-outlined text-[12px]">shield</span>
                            Camera AI ANPR
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setIsBottomCardCollapsed(true)}
                        className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                        title="Thu nhỏ để xem trọn bản đồ"
                      >
                        <span className="material-symbols-outlined text-[19px]">expand_more</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleOpenGoogleMapsDirections(currentSelectedLot.latitude, currentSelectedLot.longitude)}
                        className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-98 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">navigation</span>
                        <span>Mở Google Maps</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveViewTab('layout2d')}
                        className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm active:scale-98 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[16px]">grid_view</span>
                        <span>Xem sơ đồ 2D bãi</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* View 2: Sơ đồ ma trận ô đỗ 2D */}
        {activeViewTab === 'layout2d' && (
          <div className="flex-1 flex flex-col p-4 overflow-hidden">
            {currentSelectedLot ? (
              <>
                {/* Thanh chọn tầng thực tế của bãi & Chú thích */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-2 border-b border-slate-200 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-slate-500 mr-1">CHỌN TẦNG:</span>
                    {availableFloors.map((fl) => (
                      <button
                        key={fl.id}
                        type="button"
                        onClick={() => setSelectedFloorId(fl.id)}
                        className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                          selectedFloorId === fl.id
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                        }`}
                      >
                        {fl.name}
                      </button>
                    ))}
                  </div>

                  {/* Chú thích trạng thái ô */}
                  <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
                    <span className="flex items-center gap-1">
                      <span className="w-3 h-3 rounded bg-emerald-500"></span> Trống (Available)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-3 h-3 rounded bg-blue-600"></span> Đang chọn
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-3 h-3 rounded bg-rose-500"></span> Đã đặt / Có xe
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="w-3.5 h-3.5 rounded bg-amber-500 flex items-center justify-center text-white"><span className="material-symbols-outlined text-[10px]">bolt</span></span> Sạc EV
                    </span>
                  </div>
                </div>

                {slotConflictNotice && (
                  <div className="mb-2 px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-[16px] text-amber-600">swap_horiz</span>
                      <span>{slotConflictNotice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSlotConflictNotice(null)}
                      className="text-amber-600 hover:text-amber-900 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[15px]">close</span>
                    </button>
                  </div>
                )}

                {/* Khung Ma trận lưới (Matrix Board) */}
                <div className="flex-1 bg-white rounded-2xl border border-slate-200 p-4 overflow-auto shadow-inner relative flex">
                  {isLoadingLayout ? (
                    <div className="m-auto py-20 text-center text-xs text-slate-500 space-y-2">
                      <span className="material-symbols-outlined text-[32px] text-blue-600 animate-spin">progress_activity</span>
                      <p>Đang tải sơ đồ ma trận 2D...</p>
                    </div>
                  ) : floorLayout ? (
                    <div
                      className="grid gap-2 p-2 select-none m-auto"
                      style={{
                        gridTemplateColumns: `repeat(${floorLayout.columns}, minmax(46px, 1fr))`,
                        gridTemplateRows: `repeat(${floorLayout.rows}, minmax(46px, 1fr))`,
                      }}
                    >
                      {floorLayout.cells.map((cell, idx) => {
                        const isSelected = selectedSlotCode === cell.code;
                        const isSlot = cell.type === 'slot';
                        const isRoad = cell.type === 'road';
                        const isEntry = cell.type === 'entry';
                        const isExit = cell.type === 'exit';

                        if (isRoad) {
                          return (
                            <div
                              key={idx}
                              className="w-12 h-12 shrink-0 rounded bg-slate-100 border border-dashed border-slate-200 flex items-center justify-center text-[9px] font-mono text-slate-400"
                            >
                              ══
                            </div>
                          );
                        }

                        if (isEntry) {
                          return (
                            <div
                              key={idx}
                              className="w-12 h-12 shrink-0 rounded bg-blue-100 border border-blue-300 flex items-center justify-center text-[10px] font-bold text-blue-800 gap-0.5"
                            >
                              <span>VÀO</span>
                              <span className="material-symbols-outlined text-[12px]">east</span>
                            </div>
                          );
                        }

                        if (isExit) {
                          return (
                            <div
                              key={idx}
                              className="w-12 h-12 shrink-0 rounded bg-rose-100 border border-rose-300 flex items-center justify-center text-[10px] font-bold text-rose-800 gap-0.5"
                            >
                              <span className="material-symbols-outlined text-[12px]">east</span>
                              <span>RA</span>
                            </div>
                          );
                        }

                        if (isSlot) {
                          const isAvailable = cell.state === 'Available';
                          const isEv = cell.slotType === 'EVCharging';

                          return (
                            <div
                              key={idx}
                              onClick={() => handleSlotClick(cell)}
                              className={`w-12 h-12 shrink-0 rounded-lg flex flex-col items-center justify-center text-center cursor-pointer transition-all border font-bold text-[10px] relative ${
                                isSelected
                                  ? 'bg-blue-600 text-white border-blue-700 shadow-md scale-105 ring-2 ring-blue-300'
                                  : isAvailable
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-rose-100 text-rose-700 border-rose-300 cursor-not-allowed'
                              }`}
                            >
                              <span>{cell.code}</span>
                              {isEv && (
                                <span className="material-symbols-outlined text-[11px] text-amber-500 absolute top-0.5 right-0.5">bolt</span>
                              )}
                              {!isAvailable && (
                                <span className="material-symbols-outlined text-[12px] opacity-70">directions_car</span>
                              )}
                            </div>
                          );
                        }

                        return <div key={idx} className="w-12 h-12 shrink-0 bg-transparent" />;
                      })}
                    </div>
                  ) : null}
                </div>

                {/* Thanh chốt đặt chỗ */}
                <div className="mt-3 p-3.5 bg-white rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 shadow-xs shrink-0">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      {selectedSlotCode ? (
                        <span>
                          Đã chọn ô đỗ: <span className="text-blue-700">{selectedSlotCode}</span> ({currentSelectedLot.name})
                        </span>
                      ) : (
                        <span className="text-slate-500">Vui lòng nhấp vào một ô màu xanh trên sơ đồ để chọn chỗ.</span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Giá gửi xe: {(currentSelectedLot.pricePerHour ?? 30000).toLocaleString('vi-VN')} đ/h • Giữ chỗ tối đa 15 phút
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={!selectedSlotCode}
                    onClick={handleOpenCheckout}
                    className={`py-2 px-5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 shadow-sm ${
                      selectedSlotCode
                        ? 'bg-blue-600 hover:bg-blue-700 text-white cursor-pointer active:scale-98'
                        : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[16px]">shopping_cart_checkout</span>
                    <span>Tiếp tục đặt chỗ ô {selectedSlotCode ?? ''} &amp; Thanh toán</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-500">
                <span className="material-symbols-outlined text-[48px] text-slate-300 mb-2">grid_off</span>
                <h3 className="text-sm font-bold text-slate-700">Chưa chọn bãi đỗ xe</h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  Vui lòng chọn 1 bãi đỗ trên bản đồ hoặc danh sách bên trái để xem sơ đồ 2D.
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ======================================================== */}
      {/* MODAL CHECKOUT: DỊCH VỤ CỘNG THÊM & PHƯƠNG THỨC THANH TOÁN */}
      {/* ======================================================== */}
      {showCheckoutModal && currentSelectedLot && (
        <div className="fixed inset-0 z-1000 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200/90 max-h-[90vh] flex flex-col overflow-hidden">
            {/* 1. Header (Cố định ở trên) */}
            <div className="shrink-0 px-5 sm:px-6 py-4 border-b border-slate-100 bg-white flex items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-extrabold uppercase tracking-wider mb-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse"></span>
                  Xác nhận đặt chỗ &amp; Thanh toán
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-slate-900">{currentSelectedLot.name}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ô đỗ: <strong className="text-blue-600 font-bold">{selectedSlotCode}</strong> • {availableFloors.find((f) => f.id === selectedFloorId)?.name || 'Tầng hầm'} • Giữ chỗ 15 phút
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            {/* 2. Body (Cuộn nội dung mượt mà, viền bo không bị cắt) */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 text-xs [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200">
              {/* Xe liên kết ANPR */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-blue-600 text-[20px]">directions_car</span>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Xe liên kết nhận diện ANPR</span>
                    <span className="font-extrabold text-slate-800">
                      {vehicles.find((v) => v.isDefault)?.plateDisplay || vehicles[0]?.plateDisplay || '51K-889.32'}
                    </span>
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                  Tự mở barie
                </span>
              </div>

              {/* Dịch vụ tiện ích cộng thêm */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-blue-600">tune</span>
                  <span>Dịch vụ tiện ích cộng thêm</span>
                </span>

                <div className="space-y-2">
                  {/* EV Fast-charge */}
                  <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100/80 cursor-pointer border border-slate-200 transition-colors">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={hasEvService}
                        onChange={(e) => setHasEvService(e.target.checked)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <span>Sạc nhanh xe điện Fast-charge 120kW</span>
                          <span className="text-[10px] bg-emerald-100 text-emerald-700 px-1.5 py-0.2 rounded font-bold">EV</span>
                        </div>
                        <p className="text-[11px] text-slate-500">Tự động kích hoạt nguồn điện tại trụ ô {selectedSlotCode}</p>
                      </div>
                    </div>
                    <span className="font-bold text-blue-600 whitespace-nowrap">+50.000 đ</span>
                  </label>

                  {/* Car wash */}
                  <label className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100/80 cursor-pointer border border-slate-200 transition-colors">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={hasWashService}
                        onChange={(e) => setHasWashService(e.target.checked)}
                        className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 border-slate-300 cursor-pointer"
                      />
                      <div>
                        <div className="font-bold text-slate-800">Rửa xe bọt tuyết &amp; Hút bụi nội thất VIP</div>
                        <p className="text-[11px] text-slate-500">Kỹ thuật viên phục vụ tại chỗ trước giờ nhận xe</p>
                      </div>
                    </div>
                    <span className="font-bold text-slate-900 whitespace-nowrap">+80.000 đ</span>
                  </label>

                  {/* Insurance */}
                  <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50/60 border border-slate-200 opacity-90">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={true}
                        readOnly
                        className="w-4 h-4 rounded text-blue-600 border-slate-300 cursor-not-allowed"
                      />
                      <div>
                        <div className="font-bold text-slate-800">Bảo hiểm rủi ro ParkMaster Care</div>
                        <p className="text-[11px] text-slate-500">Bảo hiểm trầy xước &amp; đền bù 100% trong bãi</p>
                      </div>
                    </div>
                    <span className="font-bold text-emerald-600 whitespace-nowrap">0 đ (Miễn phí)</span>
                  </div>
                </div>
              </div>

              {/* Thời gian gửi & lấy xe dự kiến */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-slate-600">Giờ vào dự kiến</label>
                  <input
                    type="datetime-local"
                    value={startAtLocal}
                    onChange={(e) => setStartAtLocal(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-800 focus:outline-hidden focus:border-blue-600"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="text-[11px] font-bold text-slate-600">Giờ ra dự kiến ({durationHours} giờ)</label>
                  <input
                    type="datetime-local"
                    value={endAtLocal}
                    onChange={(e) => setEndAtLocal(e.target.value)}
                    className="h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-800 focus:outline-hidden focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Phương thức thanh toán */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-blue-600">credit_card</span>
                  <span>Phương thức thanh toán</span>
                </span>

                <div className="space-y-2">
                  {/* Pay at Gate */}
                  <label
                    onClick={() => setPaymentMethod('gate')}
                    className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-all ${
                      paymentMethod === 'gate'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="pm_method"
                        checked={paymentMethod === 'gate'}
                        onChange={() => setPaymentMethod('gate')}
                        className="w-3.5 h-3.5 text-blue-600"
                      />
                      <div>
                        <span className="font-bold block">Trả tại cổng khi ra bãi (Pay at Gate)</span>
                        <span className="text-[10px] text-slate-400 block">Giữ chỗ ngay, thanh toán tại cổng ANPR</span>
                      </div>
                    </div>
                    <span className="material-symbols-outlined text-emerald-600 text-[18px]">local_atm</span>
                  </label>

                  {/* VNPAY-QR */}
                  <label
                    onClick={() => setPaymentMethod('vnpay')}
                    className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-all ${
                      paymentMethod === 'vnpay'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="pm_method"
                        checked={paymentMethod === 'vnpay'}
                        onChange={() => setPaymentMethod('vnpay')}
                        className="w-3.5 h-3.5 text-blue-600"
                      />
                      <div>
                        <span className="font-bold block">Cổng thanh toán VNPAY-QR</span>
                        <span className="text-[10px] text-slate-400 block">Chuyển hướng sang VNPAY Sandbox</span>
                      </div>
                    </div>
                    <span className="material-symbols-outlined text-blue-600 text-[18px]">payments</span>
                  </label>

                  {/* VietQR */}
                  <label
                    onClick={() => setPaymentMethod('vietqr')}
                    className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-all ${
                      paymentMethod === 'vietqr'
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 ring-1 ring-blue-600'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <input
                        type="radio"
                        name="pm_method"
                        checked={paymentMethod === 'vietqr'}
                        onChange={() => setPaymentMethod('vietqr')}
                        className="w-3.5 h-3.5 text-blue-600"
                      />
                      <div>
                        <span className="font-bold block">Chuyển khoản nhanh VietQR</span>
                        <span className="text-[10px] text-slate-400 block">Hiển thị mã QR chuyển khoản tức thì</span>
                      </div>
                    </div>
                    <span className="material-symbols-outlined text-slate-600 text-[18px]">qr_code_2</span>
                  </label>
                </div>
              </div>

              {/* UI-13: Mã khuyến mãi / Voucher */}
              <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-amber-500">loyalty</span>
                  <span>Mã khuyến mãi / Voucher (UI-13)</span>
                </span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={voucherInput}
                    onChange={(e) => {
                      setVoucherInput(e.target.value.toUpperCase());
                      setVoucherMessage(null);
                    }}
                    placeholder="VD: PARKNEW, VIP2026, EV2026"
                    className="flex-1 h-9 px-3 rounded-lg bg-white border border-slate-300 text-xs font-mono font-bold uppercase text-slate-800 focus:outline-hidden focus:border-blue-600"
                  />
                  <button
                    type="button"
                    disabled={promoBusy}
                    onClick={handleApplyVoucher}
                    className="px-3.5 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                  >
                    {promoBusy ? 'Đang kiểm tra...' : 'Áp dụng'}
                  </button>
                </div>
                {voucherMessage && (
                  <p className={`text-[11px] font-semibold ${voucherMessage.isError ? 'text-red-600' : 'text-emerald-600'}`}>
                    {voucherMessage.text}
                  </p>
                )}
                {appliedVoucher && (
                  <div className="flex items-center justify-between text-[11px] text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md font-semibold mt-1">
                    <span>Mã {appliedVoucher.code} đã áp dụng: -{appliedVoucher.discountAmount.toLocaleString('vi-VN')} đ</span>
                    <button
                      type="button"
                      onClick={() => {
                        setAppliedVoucher(null);
                        setVoucherInput('');
                        setVoucherMessage(null);
                      }}
                      className="text-slate-400 hover:text-red-600 ml-2 cursor-pointer"
                    >
                      Gỡ
                    </button>
                  </div>
                )}
              </div>

              {/* Ghi chú điều phối (Tùy chọn) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-700">Ghi chú điều phối (Tùy chọn)</label>
                <input
                  type="text"
                  value={bookingNote}
                  onChange={(e) => setBookingNote(e.target.value)}
                  placeholder="VD: Xe gầm thấp, cần cắm sạc sớm..."
                  className="h-9 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-hidden focus:border-blue-600 focus:bg-white transition-all"
                />
              </div>
            </div>

            {/* 3. Footer (Cố định ở dưới - không bao giờ bị cắt nút) */}
            <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-slate-100 bg-slate-50/90 flex flex-col gap-3">
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Phí đỗ xe ({durationHours} giờ):</span>
                  <span className="font-semibold text-slate-800">{baseParkingFee.toLocaleString('vi-VN')} đ</span>
                </div>
                {(evFee > 0 || washFee > 0) && (
                  <div className="flex justify-between text-slate-500">
                    <span>Phí dịch vụ tiện ích cộng thêm:</span>
                    <span className="font-semibold text-blue-700">+{(evFee + washFee).toLocaleString('vi-VN')} đ</span>
                  </div>
                )}
                {voucherDiscount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>Ưu đãi voucher ({appliedVoucher?.code}):</span>
                    <span>-{voucherDiscount.toLocaleString('vi-VN')} đ</span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-1.5 border-t border-rose-100">
                  <span className="font-extrabold text-slate-900 text-sm">Tổng thanh toán:</span>
                  <span className="text-xl font-black text-rose-600">{totalAmount.toLocaleString('vi-VN')} đ</span>
                </div>
              </div>

              {bookingError && (
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {bookingError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCheckoutModal(false)}
                  className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Hủy bỏ
                </button>

                <button
                  type="button"
                  disabled={isBookingSubmitting}
                  onClick={handleConfirmCheckout}
                  className="py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:bg-rose-400 text-white font-bold text-xs transition-all shadow-sm shadow-rose-500/20 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isBookingSubmitting ? (
                    <>
                      <span className="material-symbols-outlined text-[16px] animate-spin">refresh</span>
                      <span>Đang xử lý…</span>
                    </>
                  ) : (
                    <>
                      <span className="material-symbols-outlined text-[16px]">check_circle</span>
                      <span>Xác nhận &amp; Giữ chỗ</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL XÁC NHẬN GIỮ CHỖ THÀNH CÔNG */}
      {/* ======================================================== */}
      {showBookingModal && currentSelectedLot && (
        <div className="fixed inset-0 z-1000 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-scale-up">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-3">
              <span className="material-symbols-outlined text-[28px]">check_circle</span>
            </div>

            <h3 className="text-base font-black text-center text-slate-900">
              Giữ Chỗ Thành Công!
            </h3>
            <p className="text-xs text-center text-slate-500 mt-1">
              Hệ thống đã khóa ô đỗ cho bạn trong vòng <strong>15 phút</strong>.
            </p>

            <div className="my-4 p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Mã đặt chỗ:</span>
                <span className="font-mono font-bold text-blue-700">{bookingResult?.code || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Bãi đỗ:</span>
                <span className="font-semibold text-slate-800">{bookingResult?.parkingLotName || currentSelectedLot.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Ô đỗ được chọn:</span>
                <span className="font-bold text-emerald-700">{bookingResult?.slotCode || selectedSlotCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Giữ chỗ đến:</span>
                <span className="font-bold text-amber-600">
                  {bookingResult?.holdExpiresAtUtc
                    ? new Date(bookingResult.holdExpiresAtUtc).toLocaleTimeString('vi-VN')
                    : '15:00 phút'}
                </span>
              </div>
            </div>

            {vietQrData && (
              <div className="w-full p-3.5 rounded-xl bg-blue-50 border border-blue-200 mb-4 flex flex-col items-center gap-2 text-xs">
                <span className="font-bold text-blue-900">Quét mã VietQR để hoàn tất thanh toán</span>
                <img src={vietQrData.qrImageUrl} alt="VietQR" className="w-40 h-40 rounded-lg border border-white shadow-xs bg-white" />
                <div className="w-full text-left space-y-0.5 text-[11px] text-slate-700">
                  <div>Ngân hàng: <strong>{vietQrData.bankAccountName}</strong> ({vietQrData.bankAccountNumber})</div>
                  <div>Nội dung CK: <strong className="font-mono text-blue-700">{vietQrData.transferContent}</strong></div>
                  <div>Số tiền: <strong className="text-blue-700">{vietQrData.amount.toLocaleString('vi-VN')} đ</strong></div>
                </div>
              </div>
            )}

            {paymentInitError && (
              <div className="w-full px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold mb-4 text-left">
                {paymentInitError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowBookingModal(false);
                  navigate(`/driver/payment-result?code=${encodeURIComponent(bookingResult?.code || '')}`);
                }}
                className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                <span>Biên nhận &amp; Hóa đơn</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowBookingModal(false);
                  navigate('/driver/history');
                }}
                className="py-2.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Xem lịch sử</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Action Pill trên Mobile (Chuyển nhanh Bản đồ / Danh sách - Chuẩn Google Maps / Airbnb) */}
      <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-600 md:hidden animate-in fade-in">
        <button
          type="button"
          onClick={() => setMobileTab(mobileTab === 'list' ? 'map' : 'list')}
          className="px-5 py-2.5 bg-slate-900/95 backdrop-blur-md text-white rounded-full font-bold text-xs shadow-2xl flex items-center gap-2 hover:bg-slate-800 active:scale-95 transition-all border border-slate-700 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">
            {mobileTab === 'list' ? 'map' : 'format_list_bulleted'}
          </span>
          <span>{mobileTab === 'list' ? `Xem bản đồ (${parkingLots.length})` : 'Xem danh sách bãi'}</span>
        </button>
      </div>
    </div>
  );
};
