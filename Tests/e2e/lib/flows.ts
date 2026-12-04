import { expect, test } from '@playwright/test';
import type { Api } from './api';
import { ACCOUNTS, DRIVER_CAR_ID, LOT_VINCOM } from './demo';

/**
 * Ghi chú gắn vào báo cáo HTML khi test đi đường khác luồng thật do cấu hình môi trường E2E.
 * (BUG-E2E-01 – Gate gửi gateDeviceId null làm booking kẹt Confirmed – đã được sửa trên develop; có test hồi quy trong gate.spec.ts.)
 */
export const E2E_NOTES = {
  confirmByOwner:
    'E2E không đi qua cổng thanh toán và tắt RabbitMQ (OutboxDispatcher dừng khi EventBus:Enabled=false), ' +
    'nên PaymentSucceeded không tới BookingService; booking được xác nhận bằng POST /bookings/{code}/approve của chủ bãi.',
} as const;

export function note(description: string) {
  test.info().annotations.push({ type: 'e2e-note', description });
}

/** Biển số ngẫu nhiên đúng định dạng VN (51E-123.45) để mỗi lần chạy không trùng lượt gửi xe đang mở. */
export function randomPlate(): string {
  const n = (max: number, width: number) => String(Math.floor(Math.random() * max)).padStart(width, '0');
  return `51E-${n(1000, 3)}.${n(100, 2)}`;
}

export interface BookingInfo { code: string; plate: string; qrToken: string; status: string; holdExpiresAtUtc: string }

// Một xe không được có 2 booking còn hiệu lực trùng giờ (BookingRepository.HasOverlappingBookingForVehicleAsync),
// mà mọi test dùng chung xe seed DRIVER_CAR_ID → mỗi booking lấy một khung 2 giờ riêng, dời tiếp khi bị 409.
const WINDOW_MINUTES = 130;
let nextWindow = 0;
const VEHICLE_OVERLAP = 'đã có booking đặt trước';

/** Tài xế đặt chỗ tại bãi Vincom (US-022). Mặc định bắt đầu sau ≥ 20 phút, gửi 2 giờ. */
export async function createBooking(driver: Api, opts: { plate?: string; startInMinutes?: number } = {}) {
  if (opts.startInMinutes !== undefined) return postBooking(driver, opts.plate ?? randomPlate(), opts.startInMinutes);
  for (let attempt = 0; attempt < 50; attempt++) {
    const res = await postBooking(driver, opts.plate ?? randomPlate(), 20 + nextWindow++ * WINDOW_MINUTES);
    if (res.status !== 409 || !String(res.body?.detail ?? '').includes(VEHICLE_OVERLAP)) return res;
  }
  throw new Error('Không tìm được khung giờ trống cho xe seed sau 50 lần thử.');
}

function postBooking(driver: Api, plate: string, startInMinutes: number) {
  const start = new Date(Date.now() + startInMinutes * 60_000);
  const end = new Date(start.getTime() + 2 * 3_600_000);
  return driver.post('/api/v1/bookings', {
    userId: ACCOUNTS.driver.userId,
    vehicleId: DRIVER_CAR_ID,
    plateNumber: plate,
    vehicleType: 'Sedan',
    parkingLotId: LOT_VINCOM.id,
    ownerProfileId: LOT_VINCOM.ownerProfileId,
    parkingLotName: LOT_VINCOM.name,
    zoneId: null,
    slotId: null,
    slotCode: null,
    allocationMode: 'Dynamic',
    startAtUtc: start.toISOString(),
    endAtUtc: end.toISOString(),
    totalAmount: 50_000,
    promotionCode: null,
  });
}

/** Booking đã Confirmed, sẵn sàng qua cổng. */
export async function confirmedBooking(driver: Api, owner: Api): Promise<BookingInfo> {
  const created = await createBooking(driver);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  note(E2E_NOTES.confirmByOwner);
  const approved = await owner.post(`/api/v1/bookings/${created.body.code}/approve`, {
    ownerProfileId: LOT_VINCOM.ownerProfileId,
  });
  expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  expect(approved.body.status).toBe('Confirmed');
  return { ...created.body, plate: created.body.plateNumber, status: 'Confirmed' };
}

export async function bookingStatus(api: Api, code: string): Promise<string> {
  const res = await api.get(`/api/v1/bookings/${code}`);
  expect(res.status).toBe(200);
  return res.body.status;
}

/** GateService phải tự đồng bộ booking khi xe qua cổng (Gate → Booking bằng khóa nội bộ T-802). */
export async function expectBookingStatus(api: Api, code: string, target: 'CheckedIn' | 'Completed') {
  expect(await bookingStatus(api, code)).toBe(target);
}

/**
 * US-076: nhân viên chỉ thao tác cổng khi có ca đang mở (409 SHIFT_NOT_ACTIVE). Seed chỉ có ca đã xong hôm qua,
 * nên chủ bãi xếp 1 ca đột xuất 12 giờ cho staff.vincom rồi nhân viên tự bắt đầu ca – đúng luồng trên màn hình.
 */
export async function ensureStaffOnShift(owner: Api, staff: Api) {
  const mine = await staff.get('/api/v1/gate/me/shifts');
  expect(mine.status, JSON.stringify(mine.body)).toBe(200);
  const isOpen = (s: any) => s.status === 'Open' || s.status === 1;
  if ((mine.body.shifts ?? []).some((s: any) => isOpen(s) && s.parkingLotId === LOT_VINCOM.id)) return;

  const shift = await owner.post(`/api/v1/gate/lots/${LOT_VINCOM.id}/shifts/ad-hoc`, {
    staffUserId: ACCOUNTS.staff.userId, durationMinutes: 720, isCashHolder: true,
  });
  expect(shift.status, JSON.stringify(shift.body)).toBe(201);
  const started = await staff.post(`/api/v1/gate/shifts/${shift.body.id}/start`);
  expect(started.status, JSON.stringify(started.body)).toBe(200);
}

export function gateCheckInByQr(staff: Api, booking: Pick<BookingInfo, 'plate' | 'qrToken'>, parkingLotId = LOT_VINCOM.id) {
  return staff.post('/api/v1/gate/check-in', {
    parkingLotId, method: 'Qr', plate: booking.plate, qrToken: booking.qrToken, staffUserId: ACCOUNTS.staff.userId,
  });
}

export function gateCheckOut(staff: Api, plate: string) {
  return staff.post('/api/v1/gate/check-out', {
    parkingLotId: LOT_VINCOM.id, plate, method: 'Manual', staffUserId: ACCOUNTS.staff.userId, confirmFee: true,
  });
}

/** Trọn vòng: đặt → xác nhận → vào cổng bằng QR → ra cổng chốt phí → booking Completed. */
export async function completedBooking(driver: Api, owner: Api, staff: Api): Promise<BookingInfo> {
  const booking = await confirmedBooking(driver, owner);
  const checkIn = await gateCheckInByQr(staff, booking);
  expect(checkIn.status, JSON.stringify(checkIn.body)).toBe(200);
  await expectBookingStatus(driver, booking.code, 'CheckedIn');
  const checkOut = await gateCheckOut(staff, booking.plate);
  expect(checkOut.status, JSON.stringify(checkOut.body)).toBe(200);
  await expectBookingStatus(driver, booking.code, 'Completed');
  return { ...booking, status: 'Completed' };
}
