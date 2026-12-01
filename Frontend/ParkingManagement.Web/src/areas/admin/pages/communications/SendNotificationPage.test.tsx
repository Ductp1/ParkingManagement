import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminToastContext } from '../../hooks/useAdminToast';
import { SendNotificationPage } from './SendNotificationPage';

const h = vi.hoisted(() => ({ send: vi.fn(), templates: vi.fn(), list: vi.fn() }));
vi.mock('@/api/adminCommunicationsApi', () => ({ adminCommunicationsApi: { send: h.send, templates: h.templates } }));
vi.mock('@/api/adminUsersApi', () => ({ adminUsersApi: { list: h.list } }));

const toast = vi.fn();

beforeEach(() => {
  toast.mockReset();
  h.send.mockReset();
  h.templates.mockResolvedValue([{ key: 'BOOKING_CONFIRMED', channel: 'InApp', language: 'en', title: 'Booking confirmed', body: 'Done.' }]);
  h.list.mockResolvedValue({ items: [{ id: 5, fullName: 'Nguyễn Văn Đô', email: 'do@it.test', status: 'Active', roles: ['Driver'] }], totalCount: 1 });
});
afterEach(cleanup);

const compose = async () => {
  render(
    <AdminToastContext.Provider value={{ show: toast }}>
      <MemoryRouter>
        <SendNotificationPage />
      </MemoryRouter>
    </AdminToastContext.Provider>
  );
  await screen.findByText('Type a name or an email.');
  fireEvent.change(screen.getByLabelText(/Recipient/), { target: { value: 'nguyen van do' } });
  fireEvent.click(await screen.findByRole('button', { name: /Nguyễn Văn Đô/ }));
  await waitFor(() => expect(screen.getByRole('option', { name: 'Booking confirmed (English)' })).toBeTruthy());
  fireEvent.change(screen.getByLabelText(/Template/), { target: { value: 'BOOKING_CONFIRMED|en' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Send now' }));
  return dialog;
};

describe('SendNotificationPage', () => {
  it('sends to the user picked by name using the chosen template', async () => {
    h.send.mockResolvedValue({ notificationId: 9, status: 'Sent', message: 'ok' });
    await compose();

    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' })));
    expect(h.send).toHaveBeenCalledWith({ userId: 5, channel: 'InApp', templateKey: 'BOOKING_CONFIRMED', title: 'Booking confirmed', body: 'Done.' });
  });

  it('reports a failed delivery as a failure and keeps the dialog', async () => {
    h.send.mockResolvedValue({ notificationId: 9, status: 'Failed', message: 'SMTP rejected' });
    const dialog = await compose();

    expect(await within(dialog).findByText(/not sent\. SMTP rejected/)).toBeTruthy();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ type: 'error', title: 'Notification not sent' }));
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
  });
});
