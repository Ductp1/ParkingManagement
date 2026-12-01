import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RolesPermissionsPage } from './RolesPermissionsPage';

const h = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('@/api/adminUsersApi', () => ({ adminUsersApi: { list: h.list } }));

afterEach(cleanup);

describe('RolesPermissionsPage', () => {
  it('describes each role and links its account count to the filtered user list', async () => {
    h.list.mockImplementation(({ role }: { role: string }) => Promise.resolve({ items: [], totalCount: role === 'Admin' ? 1 : 4 }));
    render(
      <MemoryRouter>
        <RolesPermissionsPage />
      </MemoryRouter>
    );

    expect((await screen.findByRole('link', { name: '1 account' })).getAttribute('href')).toBe('/admin/operations/users?role=Admin');
    const driver = screen.getByRole('heading', { name: 'Driver' }).closest('section') as HTMLElement;
    expect(within(driver).getByRole('link', { name: '4 accounts' }).getAttribute('href')).toBe('/admin/operations/users?role=Driver');
    expect(within(driver).getByText('Book a space and pay for it')).toBeTruthy();
    expect(screen.queryByText(/OwnerProfileId/)).toBeNull();
  });
});
