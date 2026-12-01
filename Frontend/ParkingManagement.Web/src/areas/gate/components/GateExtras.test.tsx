import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { gateApi, type ShiftBookingItemDto } from '@/api/gateApi';
import { ownerStructureApi } from '@/api/ownerStructureApi';
import { ExceptionPanel } from './ExceptionPanel';
import { NoShowModal } from './NoShowModal';
import { SlotOverridePanel } from './SlotOverridePanel';

const booking: ShiftBookingItemDto = {
  code: 'BK-1', bookingCode: 'BK-1', plateDisplay: '51F-123.45', slotCode: 'A-01',
  startAtUtc: '2026-11-30T01:00:00Z', endAtUtc: null, status: 'Confirmed', isOverdue: true, source: 'Booking', totalAmount: 0,
};

describe('Thao tác thêm tại cổng', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('hủy No-show theo bãi của ca, không gửi mã nhân viên', async () => {
    const cancel = vi.spyOn(gateApi, 'cancelNoShow').mockResolvedValue({ bookingCode: 'BK-1' } as never);
    const onDone = vi.fn();
    render(<NoShowModal lotId={7} booking={booking} onClose={vi.fn()} onDone={onDone} onError={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận hủy No-show' }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(cancel).toHaveBeenCalledWith('BK-1', { parkingLotId: 7, reason: undefined });
  });

  it('ngoại lệ bắt buộc lý do rồi mới gửi', async () => {
    vi.spyOn(gateApi, 'listGateExceptions').mockResolvedValue([]);
    const record = vi.spyOn(gateApi, 'recordGateException').mockResolvedValue({ eventId: 1 } as never);
    render(<ExceptionPanel lotId={7} onRecorded={vi.fn()} onError={vi.fn()} />);
    const submit = screen.getByRole('button', { name: 'Ghi nhận ngoại lệ' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: ' camera hỏng ' } });
    fireEvent.click(submit);
    await waitFor(() => expect(record).toHaveBeenCalledWith({
      parkingLotId: 7, action: 'RecordOnly', exceptionType: 'OcrFailed', reason: 'camera hỏng', plate: undefined, bookingCode: undefined,
    }));
  });

  it('ghi đè đúng slot đang chọn', async () => {
    vi.spyOn(ownerStructureApi, 'getHierarchy').mockResolvedValue({
      zones: [{ name: 'Khu A', floors: [{ name: 'Tầng 1', slots: [{ id: 5, code: 'A-01', state: 'Available', isActive: true }] }] }],
    } as never);
    const override = vi.spyOn(gateApi, 'overrideSlot').mockResolvedValue({ slotCode: 'A-01' } as never);
    render(<SlotOverridePanel lotId={7} onOverridden={vi.fn()} onError={vi.fn()} />);
    await screen.findByRole('option', { name: /A-01/ });
    fireEvent.change(screen.getByLabelText(/Lý do/), { target: { value: 'cảm biến sai' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận ghi đè' }));
    await waitFor(() => expect(override).toHaveBeenCalledWith(5, { parkingLotId: 7, newState: 'Occupied', reason: 'cảm biến sai' }));
  });
});
