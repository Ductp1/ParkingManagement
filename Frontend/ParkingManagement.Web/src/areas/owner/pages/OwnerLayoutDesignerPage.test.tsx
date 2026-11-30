import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OwnerLayoutDesignerPage } from './OwnerLayoutDesignerPage';

const h = vi.hoisted(() => ({
  hierarchy: vi.fn(),
  createZone: vi.fn(),
  createFloor: vi.fn(),
  getLayout: vi.fn(),
  getDraft: vi.fn(),
  saveDraft: vi.fn(),
  publish: vi.fn(),
}));
vi.mock('@/api/ownerStructureApi', () => ({
  ownerStructureApi: { getHierarchy: h.hierarchy, createZone: h.createZone, createFloor: h.createFloor },
}));
vi.mock('@/api/adminLayoutApi', () => ({
  adminLayoutApi: { getLayout: h.getLayout, getDraft: h.getDraft, saveDraft: h.saveDraft, publish: h.publish },
}));

const empty = { floorId: 8, floorName: 'Tầng trệt', level: 0, versionNo: 0, isPublished: false, publishedAtUtc: null, columns: 8, rows: 8, cells: [] };
const withFloor = { id: 9, totalSlots: 20, zones: [{ id: 1, code: 'A', name: 'Khu A', isClosed: false, floors: [{ id: 8, name: 'Tầng trệt', isClosed: false, slots: [] }] }] };

describe('Owner layout designer', () => {
  afterEach(() => {
    cleanup();
    Object.values(h).forEach((f) => f.mockReset());
  });
  const open = () =>
    render(
      <MemoryRouter initialEntries={['/owner/lots/9/layout']}>
        <Routes>
          <Route path="/owner/lots/:lotId/layout" element={<OwnerLayoutDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );

  it('creates the first zone and floor right on the page, reusing the zone when the floor fails', async () => {
    h.hierarchy.mockResolvedValueOnce({ id: 9, totalSlots: 20, zones: [] }).mockResolvedValue(withFloor);
    h.getLayout.mockResolvedValue(empty);
    h.createZone.mockResolvedValue({ id: 1 });
    h.createFloor.mockRejectedValueOnce(new Error('Lỗi tạm thời')).mockResolvedValue({ id: 8 });
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Tạo tầng' }));
    expect(await screen.findByText('Lỗi tạm thời')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tầng' }));

    expect(await screen.findByRole('button', { name: 'Thiết kế tầng này' })).toBeTruthy();
    expect(h.createZone).toHaveBeenCalledTimes(1);
    expect(h.createZone).toHaveBeenCalledWith(9, { code: 'A', name: 'Khu A', isOutdoor: false });
    expect(h.createFloor.mock.calls[1]).toEqual([1, { name: 'Tầng trệt', level: 0, gridColumns: expect.any(Number), gridRows: expect.any(Number) }]);
  });

  it('blocks publishing an unusable floor, builds the declared number of slots and publishes with a note', async () => {
    h.hierarchy.mockResolvedValue(withFloor);
    h.getLayout.mockResolvedValue(empty);
    h.getDraft.mockResolvedValue(empty);
    h.publish.mockResolvedValue(undefined);
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Thiết kế tầng này' }));
    expect(await screen.findByText(/Chưa thể xuất bản. Tầng chưa có ô đỗ nào./)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Xuất bản' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Tự tạo sơ đồ 20 ô' }));
    expect(screen.getByText('Tầng này 20 ô · cả bãi 20 / 20 ô đã khai – đủ')).toBeTruthy();
    expect(screen.queryByText(/Chưa thể xuất bản/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Xuất bản' }));
    fireEvent.change(screen.getByLabelText('Ghi chú thay đổi *'), { target: { value: 'Sơ đồ đầu tiên' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Xuất bản' }).at(-1)!);

    await waitFor(() => expect(h.publish).toHaveBeenCalledTimes(1));
    const [floorId, body] = h.publish.mock.calls[0];
    expect([floorId, body.changeNote]).toEqual([8, 'Sơ đồ đầu tiên']);
    expect(body.cells.filter((c: { type: string }) => c.type === 'slot')).toHaveLength(20);
    expect(await screen.findByText('Đã xuất bản sơ đồ Tầng trệt.')).toBeTruthy();
  });

  it('goes back to KYB step 3 when opened from the KYB wizard', () => {
    h.hierarchy.mockResolvedValue(withFloor);
    h.getLayout.mockResolvedValue(empty);
    render(
      <MemoryRouter initialEntries={['/owner/lots/9/layout?from=kyb']}>
        <Routes>
          <Route path="/owner/lots/:lotId/layout" element={<OwnerLayoutDesignerPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Quay lại hồ sơ KYB (bước 3)' }).getAttribute('href')).toBe('/owner/kyb?lotId=9&step=3');
  });

  it('has no 3D, version or decoration controls', async () => {
    h.hierarchy.mockResolvedValue(withFloor);
    h.getLayout.mockResolvedValue(empty);
    open();

    await screen.findByRole('button', { name: 'Thiết kế tầng này' });
    expect(screen.queryByRole('button', { name: /3D|Versions|Phiên bản/ })).toBeNull();
  });
});
