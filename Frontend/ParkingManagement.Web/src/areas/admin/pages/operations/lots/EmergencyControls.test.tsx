import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminToastContext } from '../../../hooks/useAdminToast';
import { EmergencyControls } from './EmergencyControls';

const h = vi.hoisted(() => ({ stop: vi.fn(), resume: vi.fn() }));
vi.mock('@/api/adminOperationsApi', () => ({ adminOperationsApi: { emergencyStopLot: h.stop, emergencyResumeLot: h.resume } }));

const toast = vi.fn();
const done = vi.fn();

const open = (stopped: boolean) => {
  render(
    <AdminToastContext.Provider value={{ show: toast }}>
      <EmergencyControls lotId={12} lotName="Bãi Xanh" stopped={stopped} onDone={done} />
    </AdminToastContext.Provider>
  );
  fireEvent.click(screen.getByRole('button', { name: stopped ? 'Resume operations' : 'Emergency stop' }));
  return screen.getByRole('dialog');
};

beforeEach(() => {
  h.stop.mockReset().mockResolvedValue({ status: 'Suspended', affectedBookings: 2 });
  h.resume.mockReset().mockResolvedValue({ status: 'Active' });
  toast.mockReset();
  done.mockReset();
});
afterEach(cleanup);

describe('EmergencyControls (US-069)', () => {
  it('requires a reason of at least 5 characters before stopping', async () => {
    const dialog = open(false);
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'fire' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop the lot' }));
    expect(await within(dialog).findByText('Use at least 5 characters.')).toBeTruthy();
    expect(h.stop).not.toHaveBeenCalled();

    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Fire in B1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop the lot' }));
    await waitFor(() => expect(h.stop).toHaveBeenCalledWith(12, 'Fire in B1'));
    await waitFor(() => expect(done).toHaveBeenCalled());
  });

  it('resumes a stopped lot', async () => {
    const dialog = open(true);
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Fixed now' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Resume operations' }));
    await waitFor(() => expect(h.resume).toHaveBeenCalledWith(12, 'Fixed now'));
    expect(h.stop).not.toHaveBeenCalled();
  });
});
