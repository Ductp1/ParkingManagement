import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapPoint {
  lat: number;
  lng: number;
  color: string;
}

/** Bản đồ nhỏ chỉ xem: ghim các điểm (điểm đầu làm tâm; từ 2 điểm thì thu phóng vừa đủ). */
export function PinMap({ points, label, className }: { points: MapPoint[]; label: string; className: string }) {
  const container = useRef<HTMLDivElement>(null);
  const key = points.map((p) => `${p.lat},${p.lng},${p.color}`).join('|');

  useEffect(() => {
    const parsed = key.split('|').map((s) => {
      const [lat, lng, color] = s.split(',');
      return { at: [Number(lat), Number(lng)] as [number, number], color };
    });
    const map = L.map(container.current!, { dragging: false, scrollWheelZoom: false, doubleClickZoom: false, zoomControl: false, keyboard: false });
    map.setView(parsed[0].at, 17);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      referrerPolicy: 'strict-origin-when-cross-origin', // OSM chặn yêu cầu không có Referer
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    parsed.forEach((p) => L.circleMarker(p.at, { radius: 6, color: p.color, fillOpacity: 0.8 }).addTo(map));
    if (parsed.length > 1) map.fitBounds(parsed.map((p) => p.at), { padding: [16, 16], maxZoom: 18 });
    return () => {
      map.remove();
    };
  }, [key]);

  return <div ref={container} role="img" aria-label={label} className={`isolate overflow-hidden ${className}`} />;
}
