import { configureStore } from '@reduxjs/toolkit';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { UserRole } from '@/types/auth';
import { helpSections } from './helpContent';
import { HelpPage } from './HelpPage';

const renderAs = (role: UserRole) =>
  render(
    <Provider store={configureStore({ reducer: { auth: () => ({ user: { id: 1, role, roles: [role] } }) } })}>
      <MemoryRouter initialEntries={['/help']}>
        <Routes>
          <Route path="/help" element={<HelpPage />} />
          <Route path="/admin/overview/dashboard" element={<p>admin guide</p>} />
        </Routes>
      </MemoryRouter>
    </Provider>
  );

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('HelpPage', () => {
  it('chủ bãi chỉ thấy phần của mình, mặc định tiếng Việt', () => {
    renderAs('Owner');
    expect(screen.getByRole('heading', { name: 'Lập bảng giá' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tài xế' })).toBeNull();
  });

  it('quản trị viên được chuyển sang trang hướng dẫn trong cổng quản trị', () => {
    renderAs('Admin');
    expect(screen.getByText('admin guide')).toBeTruthy();
  });

  it('ảnh thiếu thì ẩn khung ảnh', () => {
    renderAs('Driver');
    const image = screen.getByRole('img', { name: 'Tìm bãi đỗ xe' });
    fireEvent.error(image);
    expect(screen.queryByRole('img', { name: 'Tìm bãi đỗ xe' })).toBeNull();
  });

  it.each(['Admin', 'Owner', 'Staff', 'Driver'] as const)('%s có đủ hai ngôn ngữ cùng số luồng và ảnh', (role) => {
    const [vi, en] = (['vi', 'en'] as const).map((l) => helpSections(l, role));
    expect(vi.length).toBeGreaterThanOrEqual(5);
    expect(en.length).toBe(vi.length);
    const images = (s: typeof vi) => s.flatMap((x) => x.lines.filter((l) => l.startsWith('![')).map((l) => l.slice(l.indexOf('('))));
    expect(images(en)).toEqual(images(vi));
  });
});
