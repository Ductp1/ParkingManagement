import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RateCardModal } from './RateCardModal';

vi.mock('@/api/ownerPricingApi', () => ({ ownerPricingApi: { createRateCard: vi.fn() } }));
afterEach(cleanup);

const open = (canStartNow: boolean) =>
  render(<RateCardModal isOpen onClose={() => {}} onSuccess={() => {}} parkingLotId={1} ownerProfileId={1} canStartNow={canStartNow} />);
const activate = () => screen.getByRole('button', { name: /Kích hoạt bảng giá/ }) as HTMLButtonElement;

describe('RateCardModal', () => {
  it('cảnh báo ngay khi bậc giá bị hở và khoá nút kích hoạt', () => {
    open(false);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(activate().disabled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Xóa bậc 2' }));

    expect(screen.getByRole('alert').textContent).toContain('hở 60–240 phút');
    expect(activate().disabled).toBe(true);
  });

  it('"Áp dụng ngay" chỉ có khi bãi chưa từng có giá', () => {
    open(false);
    expect(screen.queryByText(/Áp dụng ngay \(/)).toBeNull();
    cleanup();
    open(true);
    expect(screen.getByRole('checkbox')).toBeTruthy();
  });
});
