import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LayoutReviewPanel } from './LayoutReviewPanel';

const h = vi.hoisted(() => ({ hierarchy: vi.fn(), getLayout: vi.fn() }));
vi.mock('@/api/adminOperationsApi', () => ({ adminOperationsApi: { getParkingLotHierarchy: h.hierarchy } }));
vi.mock('@/api/adminLayoutApi', () => ({ adminLayoutApi: { getLayout: h.getLayout } }));

describe('KYB parking layout step', () => {
  afterEach(cleanup);

  it('counts published floors and opens the designer', async () => {
    h.hierarchy.mockResolvedValue({ zones: [{ floors: [{ id: 1 }, { id: 2 }] }] });
    h.getLayout.mockImplementation((id: number) =>
      Promise.resolve(id === 1 ? { versionNo: 2, publishedAtUtc: '2026-11-28T00:00:00Z' } : { versionNo: 0, publishedAtUtc: null }));
    const design = vi.fn();

    render(<LayoutReviewPanel lotId={9} activeSlotCount={12} onDesign={design} />);

    expect(await screen.findByText('1 of 2 floors')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Design layout' }));
    expect(design).toHaveBeenCalledTimes(1);
  });
});
