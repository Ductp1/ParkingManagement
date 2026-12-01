import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { helpSections } from '@/areas/help/helpContent';
import { ADMIN_SECTIONS } from '../navigation';
import { GUIDE_START, GuideDrawer } from './GuideDrawer';

afterEach(cleanup);

const tabIds = ADMIN_SECTIONS.flatMap((s) => s.tabs.filter((t) => t.available).map((t) => `${s.key}/${t.key}`));

describe('GuideDrawer', () => {
  it.each(['en', 'vi'] as const)('%s: có đủ bài tổng quan và một bài chi tiết cho mọi tab đang dùng', (lang) => {
    const topics = helpSections(lang, 'Admin');
    expect(topics.map((t) => t.id)).toEqual([GUIDE_START, ...tabIds]);
    topics.forEach((t) => {
      expect(t.lines.filter((l) => l.startsWith('### ')).length, t.id).toBeGreaterThanOrEqual(2);
    });
  });

  it('mở đúng bài của tab đang xem, bấm mục khác thì báo mục đó', () => {
    const onSelect = vi.fn();
    render(<GuideDrawer topic="finance/payouts" onSelect={onSelect} onClose={() => {}} />);
    expect(screen.getByRole('heading', { level: 3, name: 'Payouts' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Holidays' }));
    expect(onSelect).toHaveBeenCalledWith('access/holidays');
  });

  it('mục lạ thì mở phần tổng quan', () => {
    render(<GuideDrawer topic="finance/unknown" onSelect={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('heading', { level: 3, name: 'How the platform works' })).toBeTruthy();
  });
});
