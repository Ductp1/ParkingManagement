import { adminRequest, cleanParams } from './adminClientApi';
import type {
  AdminBookingDetailDto,
  AdminBookingSummaryDto,
  AdminGateDeviceDto,
  AdminParkingLotDto,
  AdminParkingSessionDto,
  AdminPaymentDto,
  AdminVehicleDto,
  OwnerParkingLotItemDto,
  ParkingLotHierarchyDto,
} from '@/types/adminOperations';
import type { ParkingSessionStatus } from '@/types/adminEnums';
import type { ShiftStatus, ShiftSummary, ShiftView } from './shiftApi';

/** API đang có của các service khác, dùng ở tab Operations của Admin Portal (đều đi qua Gateway). */
export const adminOperationsApi = {
  /** ParkingService – chi tiết bãi (US-018). */
  getParkingLot: (id: number) => adminRequest<AdminParkingLotDto>({ method: 'GET', url: `/api/v1/parking-lots/${id}` }),

  /** ParkingService – cây Zone/Floor/Slot của bãi. */
  getParkingLotHierarchy: (id: number) =>
    adminRequest<ParkingLotHierarchyDto>({ method: 'GET', url: `/api/v1/parking-lots/${id}/hierarchy` }),

  /** ParkingService – các bãi của một chủ bãi. */
  getOwnerParkingLots: (ownerProfileId: number) =>
    adminRequest<OwnerParkingLotItemDto[]>({ method: 'GET', url: `/api/v1/parking-lots/owner/${ownerProfileId}` }),

  /** ParkingService US-069 – trạng thái vận hành rút gọn (cờ dừng khẩn cấp). */
  getOperationalStatus: (id: number) =>
    adminRequest<{ status: string; emergencyStopped: boolean }>({ method: 'GET', url: `/api/v1/parking-lots/${id}/operations-status` }),

  /** ParkingService US-069 – đóng bãi khẩn cấp (reason ≥ 5 ký tự, confirm bắt buộc). */
  emergencyStopLot: (id: number, reason: string) =>
    adminRequest<{ status: string; affectedBookings: number; auditLogId?: string | null }>({
      method: 'POST',
      url: `/api/v1/parking-lots/${id}/emergency-stop`,
      data: { reason, confirm: true },
    }),

  /** ParkingService US-069 – gỡ đóng bãi khẩn cấp. */
  emergencyResumeLot: (id: number, reason: string) =>
    adminRequest<{ status: string; auditLogId?: string | null }>({
      method: 'POST',
      url: `/api/v1/parking-lots/${id}/emergency-resume`,
      data: { reason },
    }),

  /** BookingService – chi tiết booking theo mã. */
  getBooking: (code: string) =>
    adminRequest<AdminBookingDetailDto>({ method: 'GET', url: `/api/v1/bookings/${encodeURIComponent(code)}` }),

  /** BookingService – booking của một người dùng. */
  getUserBookings: (userId: number) =>
    adminRequest<AdminBookingSummaryDto[]>({ method: 'GET', url: '/api/v1/bookings', params: { userId } }),

  /** PaymentService – các lần thanh toán của một booking. */
  getBookingPayments: (bookingId: number) =>
    adminRequest<AdminPaymentDto[]>({ method: 'GET', url: '/api/v1/payments', params: { bookingId } }),

  /** GateService – lượt gửi xe của một bãi. */
  getLotSessions: (parkingLotId: number, status?: ParkingSessionStatus) =>
    adminRequest<AdminParkingSessionDto[]>({
      method: 'GET',
      url: '/api/v1/parking-sessions',
      params: cleanParams({ parkingLotId, status }),
    }),

  /** GateService US-076 – Admin chỉ đọc ca trực. */
  getShifts: (query: { status?: ShiftStatus; parkingLotId?: number; fromUtc?: string; toUtc?: string; page: number; pageSize: number }) =>
    adminRequest<{ items: ShiftView[]; total: number; page: number; pageSize: number }>({ method: 'GET', url: '/api/v1/gate/admin/shifts', params: cleanParams(query) }),

  getShiftSummary: (id: number) => adminRequest<ShiftSummary>({ method: 'GET', url: `/api/v1/gate/shifts/${id}/summary` }),

  /** GateService – lượt gửi xe mọi bãi, mọi trạng thái (Admin, chỉ đọc). */
  getSessions: (query: { parkingLotId?: number; status?: ParkingSessionStatus; isWalkIn?: boolean; search?: string; page: number; pageSize: number }) =>
    adminRequest<{ items: AdminParkingSessionDto[]; total: number; page: number; pageSize: number }>({
      method: 'GET',
      url: '/api/v1/gate/admin/sessions',
      params: cleanParams(query),
    }),

  /** GateService – thiết bị cổng. */
  getGateDevices: () => adminRequest<AdminGateDeviceDto[]>({ method: 'GET', url: '/api/v1/gate-devices' }),

  /** VehicleService – xe của một người dùng. */
  getUserVehicles: (userId: number) =>
    adminRequest<AdminVehicleDto[]>({ method: 'GET', url: '/api/v1/vehicles', params: { userId } }),
};
