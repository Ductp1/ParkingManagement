import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminApiError } from '@/api/adminClientApi';
import type { AdminParkingSessionDto } from '@/types/adminOperations';
import { GateSessionsPage } from './GateActivityPages';
import { renderAt, summary } from '../lots/lotTestFixtures';

const h = vi.hoisted(() => ({ lotsSummary: vi.fn(), occupancy: vi.fn(), getSessions: vi.fn(), getGateDevices: vi.fn() }));
vi.mock('@/api/adminLotsApi', () => ({ adminLotsApi: { lotsSummary: h.lotsSummary, occupancy: h.occupancy } }));
vi.mock('@/api/adminOperationsApi', () => ({ adminOperationsApi: { getSessions: h.getSessions, getGateDevices: h.getGateDevices } }));

const PATH = '/admin/operations/gate-activity';
const location = () => screen.getByTestId('location').textContent ?? '';
const picker = () => screen.getByLabelText('Lot') as HTMLSelectElement;

const session = (patch: Partial<AdminParkingSessionDto> = {}): AdminParkingSessionDto => ({
  id: 7,
  code: 'SS-0007',
  parkingLotId: 2,
  plateNumber: '43A12345',
  plateDisplay: '43A-123.45',
  isWalkIn: true,
  bookingCode: null,
  slotCode: null,
  status: 'Active',
  entryAtUtc: '2026-11-12T02:00:00Z',
  exitAtUtc: null,
  minutesParked: 30,
  checkInMethod: 'Qr',
  entryOcrConfidence: null,
  fee: null,
  ...patch,
});

beforeEach(() => {
  Object.values(h).forEach((fn) => fn.mockReset());
  h.lotsSummary.mockResolvedValue(summary());
  h.getSessions.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const page = (items: AdminParkingSessionDto[]) => ({ items, total: items.length, page: 1, pageSize: 20 });
const anyLot = { parkingLotId: undefined, status: undefined, isWalkIn: undefined, search: undefined, page: 1, pageSize: 20 };

describe('GateSessionsPage (US-048, US-081)', () => {
  it('shows every lot and status first, with lot names in the table', async () => {
    h.getSessions.mockResolvedValue(page([session()]));
    renderAt(PATH, PATH, <GateSessionsPage />);

    const row = (await screen.findByText('SS-0007')).closest('tr') as HTMLElement;
    expect(h.getSessions).toHaveBeenCalledWith(anyLot);
    expect(await within(row).findByText('Bãi Đỏ')).toBeTruthy();
    expect(location()).toBe(PATH);
  });

  it('offers active and suspended lots only, defaulting to all lots', async () => {
    renderAt(PATH, PATH, <GateSessionsPage />);

    await waitFor(() => expect(picker().disabled).toBe(false));
    const options = within(picker()).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['All lots', 'Bãi Xanh · Hồ Chí Minh', 'Bãi Đỏ · Đà Nẵng (Suspended)']);
  });

  it('asks the server for the chosen lot and walk-in filter', async () => {
    renderAt(PATH, PATH, <GateSessionsPage />);
    await waitFor(() => expect(picker().disabled).toBe(false));

    fireEvent.change(picker(), { target: { value: '2' } });
    await waitFor(() => expect(location()).toBe(`${PATH}?lot=2`));
    await waitFor(() => expect(h.getSessions).toHaveBeenLastCalledWith({ ...anyLot, parkingLotId: 2 }));

    fireEvent.change(screen.getByLabelText('Walk-in'), { target: { value: 'no' } });
    await waitFor(() => expect(h.getSessions).toHaveBeenLastCalledWith({ ...anyLot, parkingLotId: 2, isWalkIn: false }));
  });

  it('keeps a lot id from the URL that is not in the list', async () => {
    renderAt(PATH, `${PATH}?lot=99`, <GateSessionsPage />);

    await waitFor(() => expect(picker().disabled).toBe(false));
    expect(picker().value).toBe('99');
    expect(within(picker()).getByRole('option', { name: 'Unknown lot' })).toBeTruthy();
    expect(h.getSessions).toHaveBeenCalledWith({ ...anyLot, parkingLotId: 99 });
  });

  it('shows the empty state when there are no sessions', async () => {
    renderAt(PATH, PATH, <GateSessionsPage />);

    expect(await screen.findByText('No sessions')).toBeTruthy();
  });

  it('shows an error with retry when sessions cannot be loaded', async () => {
    h.getSessions.mockRejectedValueOnce(new AdminApiError(500, 'Lỗi hệ thống', { title: 'Lỗi hệ thống', detail: 'Lỗi hệ thống' }));
    renderAt(PATH, PATH, <GateSessionsPage />);

    expect(await screen.findByText('Could not load sessions')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No sessions')).toBeTruthy();
  });

  it('disables the picker while lots are loading', async () => {
    h.lotsSummary.mockReturnValue(new Promise(() => {}));
    renderAt(PATH, PATH, <GateSessionsPage />);

    expect(picker().disabled).toBe(true);
    expect(within(picker()).getByRole('option', { name: 'Loading…' })).toBeTruthy();
  });
});
