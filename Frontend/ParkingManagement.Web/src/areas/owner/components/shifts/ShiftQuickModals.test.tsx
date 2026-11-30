import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShiftTemplate } from '@/api/shiftApi';
import { AdHocShiftModal } from './ShiftQuickModals';

const h = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock('@/api/shiftApi', () => ({ shiftApi: { create: h.create } }));

const template = (id: number, name: string, startTime: string, endTime: string, isCashHolder = true): ShiftTemplate =>
  ({ id, parkingLotId: 12, name, startTime, endTime, isCashHolder, isActive: true });
const templates = [template(1, 'Ca 1', '06:00:00', '14:00:00'), template(2, 'Ca 2', '14:00:00', '22:00:00', false), template(3, 'Ca 3', '22:00:00', '06:00:00')];

const open = (now: string, list = templates) => {
  vi.setSystemTime(new Date(now));
  render(<AdHocShiftModal lotId={12} lotName="Bãi Mẫu" staff={[{ id: 5, label: 'Nhân viên Mẫu' }]} templates={list} onClose={() => {}} onSaved={() => {}} />);
};
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Tạo ca nhanh' }));

describe('AdHocShiftModal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    h.create.mockResolvedValue({});
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    h.create.mockReset();
  });

  it('offers the end of each saved shift and creates the shift up to the chosen one', async () => {
    open('2026-11-30T13:00:00+07:00');

    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(expect.arrayContaining([
      '14:00 · Ca 1 (06:00–14:00)',
      '22:00 · Ca 2 (14:00–22:00)',
      '06:00 ngày mai · Ca 3 (22:00–06:00)',
    ]));
    fireEvent.change(screen.getByLabelText(/Trực đến/), { target: { value: '2' } });
    submit();

    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    expect(h.create.mock.calls[0]).toEqual([12, [{
      staffUserId: 5, startUtc: '2026-11-30T06:00:00.000Z', endUtc: '2026-11-30T15:00:00.000Z', isCashHolder: false, templateId: 2,
    }]]);
  });

  it('skips a shift that ends in under 15 minutes', async () => {
    open('2026-11-30T13:50:00+07:00');
    submit();

    await waitFor(() => expect(h.create).toHaveBeenCalled());
    expect(h.create.mock.calls[0][1][0].templateId).toBe(2);
  });

  it('asks for a time when the lot has no saved shift', () => {
    open('2026-11-30T13:00:00+07:00', []);
    submit();
    expect(screen.getByText('Hãy chọn giờ kết thúc ca.')).toBeTruthy();
    expect(h.create).not.toHaveBeenCalled();
  });
});
