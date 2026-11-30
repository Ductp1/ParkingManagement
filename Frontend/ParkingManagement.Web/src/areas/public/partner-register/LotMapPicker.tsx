import { useEffect, useEffectEvent, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import type { AddressParts } from './registrationForm';
import { reverseGeocode } from './reverseGeocode';
import { buttonClass } from './styles';

const HCMC: L.LatLngTuple = [10.7769, 106.7009];

interface LotMapProps {
  onAddress: (address: AddressParts) => void;
  /** Toạ độ điểm vừa ghim (gọi trước khi tra địa chỉ, kể cả khi tra lỗi) – hộp tạo bãi của chủ bãi dùng làm toạ độ bãi. */
  onPick?: (lat: number, lng: number) => void;
  /** Điểm đã ghim trước đó: mở bản đồ tại đây và hiện sẵn ghim. */
  initial?: { lat: number; lng: number } | null;
}

/** Bản đồ chọn vị trí bãi → điền ba ô địa chỉ. Ô nhập tay vẫn dùng được khi bản đồ / dịch vụ lỗi. */
function LotMap({ onAddress, onPick, initial }: LotMapProps) {
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState('');

  const request = useRef<AbortController | null>(null);
  const lastAt = useRef(0);
  const marker = useRef<L.CircleMarker | null>(null);
  const initialRef = useRef(initial);

  const pick = useEffectEvent(async (map: L.Map, at: L.LatLng) => {
    if (Date.now() - lastAt.current < 1000) return; // giới hạn 1 yêu cầu/giây của Nominatim
    lastAt.current = Date.now();
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    marker.current?.remove();
    marker.current = L.circleMarker(at, { radius: 8, color: '#2c5cf2', fillOpacity: 0.8 }).addTo(map);
    onPick?.(at.lat, at.wrap().lng);
    setStatus('Đang tìm địa chỉ…');
    try {
      const found = await reverseGeocode(at.lat, at.wrap().lng, controller.signal);
      if (controller.signal.aborted) return;
      if (!found) return setStatus('Không tìm được địa chỉ tại điểm này. Chọn điểm khác trong Việt Nam hoặc nhập tay.');
      onAddress(found);
      setStatus(found.ward && found.street ? 'Đã điền địa chỉ. Vui lòng kiểm tra lại các ô bên dưới.' : 'Đã điền một phần địa chỉ. Vui lòng nhập thêm các ô còn trống.');
    } catch {
      if (!controller.signal.aborted) setStatus('Không tra được địa chỉ lúc này. Vui lòng thử lại hoặc nhập tay.');
    }
  });

  useEffect(() => {
    const start = initialRef.current;
    const map = L.map(container.current!).setView(start ? [start.lat, start.lng] : HCMC, start ? 17 : 13);
    if (start) marker.current = L.circleMarker([start.lat, start.lng], { radius: 8, color: '#2c5cf2', fillOpacity: 0.8 }).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin', // OSM chặn yêu cầu không có Referer
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => void pick(map, e.latlng));
    map.on('keydown', (e: L.LeafletKeyboardEvent) => {
      // Chỉ khi đang focus chính bản đồ (không phải nút zoom / link ghi nguồn).
      if (e.originalEvent.key === 'Enter' && e.originalEvent.target === container.current) {
        e.originalEvent.preventDefault(); // không để Enter gửi form
        void pick(map, map.getCenter());
      }
    });
    return () => {
      request.current?.abort();
      map.remove();
    };
  }, []);

  return (
    <div className="flex flex-col gap-2">
      <p id="pr-lotMap-help" className="text-xs text-(--admin-text-secondary)">
        Bấm vào vị trí bãi trên bản đồ (bàn phím: phím mũi tên để di chuyển, Enter để chọn tâm bản đồ). Toạ độ điểm chọn được gửi tới
        OpenStreetMap để tra địa chỉ.
      </p>
      {/* isolate: lớp của Leaflet (z-index 400+) không đè lên thanh thao tác. */}
      <div
        ref={container}
        role="application"
        aria-label="Bản đồ chọn vị trí bãi"
        aria-describedby="pr-lotMap-help"
        className="isolate h-72 w-full overflow-hidden rounded-lg border border-(--admin-border-default)"
      />
      <p role="status" className="text-xs text-(--admin-text-secondary)">
        {status}
      </p>
    </div>
  );
}

export function LotMapPicker({ onAddress, onPick, initial, disabled, defaultOpen = false }: LotMapProps & { disabled?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="flex flex-col gap-3">
      <button type="button" className={`${buttonClass('secondary')} w-fit`} aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}>
        <MapPin size={16} aria-hidden="true" />
        {open ? 'Ẩn bản đồ' : 'Chọn trên bản đồ'}
      </button>
      {open && <LotMap onAddress={onAddress} onPick={onPick} initial={initial} />}
    </div>
  );
}
