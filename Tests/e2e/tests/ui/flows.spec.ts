import { ACCOUNTS, LOT_VINCOM } from '../../lib/demo';
import { completedBooking, createBooking, randomPlate } from '../../lib/flows';
import { expect, signInAs, test } from '../../lib/ui';

// 3 luồng nghiệm thu trên giao diện – dữ liệu chuẩn bị bằng API (fixture `api`), kiểm tra và thao tác trên màn hình.

test.describe('Luồng 1 – Tài xế (UI)', () => {
  test('trang chủ lấy vị trí GPS và hiện bãi gần nhất từ API (US-014)', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: LOT_VINCOM.lat, longitude: LOT_VINCOM.lng });
    await signInAs(page, 'driver');
    const search = page.waitForResponse(r => r.url().includes('/api/v1/parking-lots/search') && r.ok());
    await page.goto('/driver');
    await search;
    await expect(page.getByText(LOT_VINCOM.name).first()).toBeVisible();
  });

  test('lịch sử đặt chỗ hiện booking vừa đặt (UI-11)', async ({ page, api }) => {
    const created = await createBooking(await api.as('driver'));
    expect(created.status, JSON.stringify(created.body)).toBe(201);

    await signInAs(page, 'driver');
    const list = page.waitForResponse(r => r.url().includes('/api/v1/bookings?') && r.ok());
    await page.goto('/driver/history');
    await list;
    await expect(page.getByRole('heading', { name: 'Lịch sử đặt chỗ' })).toBeVisible();
    await page.getByPlaceholder('Tìm theo mã vé, tên bãi hoặc biển số...').fill(created.body.code);
    await expect(page.getByText(created.body.code)).toBeVisible();
  });
});

test.describe('Luồng 2 – Cổng (UI)', () => {
  test('nhân viên check-in khách vãng lai, chốt phí và mở barie ra (T-702, US-045)', async ({ page }) => {
    const plate = randomPlate();
    await signInAs(page, 'staff');
    await page.goto('/gate');

    const plateRe = plate.replace('.', '\\.');
    // Làn vào chỉ mở khi nhân viên đang trong ca (US-076) – global-setup đã mở ca cho staff.vincom.
    await expect(page.getByText(/ĐANG TRỰC/)).toBeVisible();
    await page.getByPlaceholder('Nhập biển số (VD: 51F-123.45)...').fill(plate);
    await page.getByRole('button', { name: /MỞ BARIE VÀO/ }).click();
    await expect(page.getByText(new RegExp(`Đã check-in xe ${plateRe}`))).toBeVisible();

    await page.getByPlaceholder('Nhập biển số xe ra (VD: 51F-123.45)...').fill(plate);
    await page.getByRole('button', { name: /TÍNH PHÍ/ }).click();
    const modal = page.getByRole('dialog');
    await expect(modal.getByText('Thanh toán tại cổng ra')).toBeVisible();
    await expect(modal.getByText('Tổng phí phiên')).toBeVisible();

    await modal.getByRole('button', { name: /Mở barie ra/ }).click();
    await expect(page.getByText(new RegExp(`Xe ${plateRe} đã check-out`))).toBeVisible();
  });
});

test.describe('Luồng 3 – Chủ bãi & Admin (UI)', () => {
  test('Admin xem danh sách FAQ lấy từ SupportService (US-092)', async ({ page }) => {
    await signInAs(page, 'admin');
    const faqs = page.waitForResponse(r => r.url().includes('/api/v1/faqs') && r.ok());
    await page.goto('/admin/communications/faq');
    await faqs;
    await expect(page.getByText('Tôi được giữ chỗ trong bao lâu?')).toBeVisible();
  });

  test('chủ bãi nhận khiếu nại mới và gửi giải trình trên màn Phản hồi (US-088, US-089)', async ({ page, api }) => {
    const driver = await api.as('driver');
    const booking = await completedBooking(driver, await api.as('owner'), await api.as('staff'));
    const complaint = await driver.post('/api/v1/complaints', {
      userId: ACCOUNTS.driver.userId, bookingCode: booking.code, category: 'Overcharge',
      description: 'E2E UI: bị tính thêm block cuối dù ra sớm.',
    });
    expect(complaint.status, JSON.stringify(complaint.body)).toBe(201);
    const code: string = complaint.body.code;

    await signInAs(page, 'owner');
    await page.goto('/owner/feedback');
    await expect(page.getByRole('heading', { name: 'Phản hồi Khiếu nại & Đánh giá' })).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: code });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Giải trình (48h)' }).click();

    // DisputeDetailModal không khai báo role="dialog" → tìm theo tiêu đề và nhãn trong modal.
    await expect(page.getByText(`Chi tiết tranh chấp ${code}`)).toBeVisible();
    await page.getByPlaceholder(/Nhập chi tiết giải trình của chủ bãi/).fill('Log cổng cho thấy xe ra đúng giờ tính phí, đính kèm log.');
    await page.getByRole('button', { name: 'Gửi giải trình cho nền tảng' }).click();
    await expect(page.getByText(`Đã gửi giải trình tranh chấp ${code} thành công.`)).toBeVisible();
  });

  test('Admin ẩn đánh giá bị chủ bãi báo cáo (US-094 AC2)', async ({ page, api }) => {
    const driver = await api.as('driver');
    const owner = await api.as('owner');
    const booking = await completedBooking(driver, owner, await api.as('staff'));
    const review = await driver.post('/api/v1/reviews', { bookingCode: booking.code, rating: 1, comment: 'E2E UI: đánh giá cần kiểm duyệt.' });
    expect(review.status, JSON.stringify(review.body)).toBe(201);
    const id: number = review.body.id;
    expect((await owner.post(`/api/v1/reviews/${id}/report`, { reason: 'Tài xế không đỗ tại bãi vào ngày được đánh giá.' })).status).toBe(200);

    await signInAs(page, 'admin');
    await page.goto('/admin/support/reviews');
    await page.getByRole('row').filter({ hasText: `Review #${id}` }).getByRole('button', { name: 'Review' }).click();
    await page.getByRole('button', { name: 'Hide review' }).first().click();
    const dialog = page.getByRole('dialog').filter({ hasText: 'Reason for hiding' });
    await dialog.getByRole('textbox').fill('Nội dung sai sự thật, đã đối chiếu log cổng.');
    await dialog.getByRole('button', { name: 'Hide review' }).click();
    await expect(page.getByText('Review hidden')).toBeVisible();

    const lot = await api.anonymous.get(`/api/v1/reviews?parkingLotId=${LOT_VINCOM.id}`);
    expect(lot.body.latest.map((r: any) => r.id)).not.toContain(id);
  });
});
