import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OwnerLayoutDesignerPage } from './OwnerLayoutDesignerPage';

const h = vi.hoisted(() => ({ hierarchy: vi.fn(), getLayout: vi.fn() }));
vi.mock('@/api/adminOperationsApi', () => ({ adminOperationsApi: { getParkingLotHierarchy: h.hierarchy } }));
vi.mock('@/api/adminLayoutApi', () => ({ adminLayoutApi: { getLayout: h.getLayout } }));

describe('Owner layout designer', () => {
  afterEach(cleanup);
  const open = () =>
    render(
      <MemoryRouter initialEntries={['/owner/lots/9/layout']}>
        <Routes>
          <Route path="/owner/lots/:lotId/layout" element={<OwnerLayoutDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );

  it('lets the owner edit the lot layout, without admin-only floor, version and decoration actions', async () => {
    h.hierarchy.mockResolvedValue({ zones: [{ id: 1, code: 'A', name: 'A', isClosed: false, floors: [{ id: 8, name: 'G', isClosed: false }] }] });
    h.getLayout.mockResolvedValue({
      floorId: 8, floorName: 'G', level: 0, versionNo: 0, isPublished: false, publishedAtUtc: null, columns: 2, rows: 2, cells: [],
    });
    open();

    expect(await screen.findByRole('button', { name: 'Edit layout' })).toBeTruthy();
    expect(h.hierarchy).toHaveBeenCalledWith(9);
    expect(screen.queryByRole('button', { name: 'Versions' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add floor' })).toBeNull();
  });

  it('points the owner to the structure tab when the lot has no floor', async () => {
    h.hierarchy.mockResolvedValue({ zones: [] });
    open();

    expect(await screen.findByText(/Add a zone and a floor first/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add floor' })).toBeNull();
  });
});
