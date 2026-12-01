import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LotDecorationDto } from '@/types/adminDecorations';
import { AdminToastProvider } from '../../../../components/AdminToastProvider';
import { DecorationsPanel } from './DecorationsPanel';
import type { FloorModel } from './layoutModel';

const h = vi.hoisted(() => ({ upload: vi.fn(), move: vi.fn(), remove: vi.fn() }));
vi.mock('@/api/adminDecorationsApi', () => ({ MAX_MODEL_BYTES: 20 * 1024 * 1024, adminDecorationsApi: h }));

const floor: FloorModel = { floorId: 8, floorName: 'Ground', level: 0, model: { columns: 3, rows: 2, cells: [] } };
const tree: LotDecorationDto = {
  id: 4, parkingLotId: 9, floorId: 8, fileName: 'tree.glb', sha256: 'ab', sizeBytes: 24, createdAtUtc: '2026-11-28T00:00:00Z',
  x: 1, y: 0, rotationDeg: 270, scale: 1, modelPath: '/api/v1/admin/decorations/4/model.glb?v=ab',
};

describe('Decorations panel', () => {
  const changed = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    for (const call of [h.upload, h.move, h.remove]) call.mockResolvedValue(tree);
  });
  afterEach(cleanup);
  const show = () =>
    render(
      <AdminToastProvider>
        <DecorationsPanel lotId={9} floor={floor} decorations={[tree, { ...tree, id: 5, floorId: 99, fileName: 'other.glb' }]} onChanged={changed} />
      </AdminToastProvider>,
    );
  const pick = (name: string) =>
    fireEvent.change(screen.getByLabelText(/Add a model/), { target: { files: [new File(['glTF'], name)] } });

  it('rejects a file that is not .glb', () => {
    show();
    pick('tree.blend');
    expect(screen.getByText(/Choose a .glb file/)).toBeTruthy();
    expect(screen.queryByTestId('layout-grid')).toBeNull();
  });

  it('uploads the chosen model at the clicked cell', async () => {
    show();
    pick('bench.glb');
    fireEvent.click(screen.getByRole('button', { name: 'Column 3, row 2: empty' }), { detail: 0 });

    await waitFor(() => expect(changed).toHaveBeenCalled());
    const [lotId, floorId, file, placement] = h.upload.mock.calls[0];
    expect([lotId, floorId, file.name, placement]).toEqual([9, 8, 'bench.glb', { x: 2, y: 1, rotationDeg: 0, scale: 1 }]);
  });

  it('rotates and deletes the models of the selected floor only', async () => {
    show();
    expect(screen.queryByText(/other.glb/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Rotate tree.glb' }));
    await waitFor(() => expect(h.move).toHaveBeenCalledWith(4, { x: 1, y: 0, rotationDeg: 0, scale: 1 }));

    await waitFor(() => expect(screen.getByRole('button', { name: 'Delete tree.glb' })).toHaveProperty('disabled', false));
    fireEvent.click(screen.getByRole('button', { name: 'Delete tree.glb' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(h.remove).toHaveBeenCalledWith(4));
  });
});
