import { request } from '@playwright/test';
import { expect, login, test, type Api } from '../../lib/api';
import { ACCOUNTS, DISPUTE_AWAITING_OWNER, LOT_VINCOM } from '../../lib/demo';
import { GATEWAY_URL } from '../../lib/env';
import { completedBooking } from '../../lib/flows';

/**
 * Form "Trở thành đối tác chủ bãi" – dữ liệu giả lấy theo PartnerRegistrationApiTests (integration test của AdminService):
 * 4 giấy tờ bắt buộc (đăng ký kinh doanh, giấy tờ mặt bằng, 2 mặt CCCD) là file PDF / PNG tối thiểu.
 */
function partnerForm(taxCode: string): FormData {
  const form = new FormData();
  const text: Record<string, string> = {
    fullName: 'Trần Thị Bình', email: `driver2.${taxCode}@baixe.test`, phone: '0912345678', businessType: 'Company',
    businessName: 'Công ty TNHH Bãi xe Bình An', taxCode, businessAddress: '1 Võ Văn Ngân, TP. Thủ Đức',
    legalRepresentativeName: 'Trần Thị Bình', legalRepresentativeIdNumber: '079190001234',
    legalRepresentativeDateOfBirth: '1990-05-20', legalRepresentativeAddress: 'Số 1 Đường Giả, Phường Mẫu, TP. Thử',
    legalRepresentativeIdIssueDate: '2021-06-01',
    legalRepresentativeIdIssuePlace: 'Cục Cảnh sát quản lý hành chính về trật tự xã hội', legalRepresentativeGender: 'Nữ',
    lotCount: '1', primaryLotAddress: '10 Kha Vạn Cân, TP. Thủ Đức', estimatedCarSlots: '30', consentAccepted: 'true',
    payoutBankBin: '970436', payoutBankName: 'Vietcombank', payoutBankAccountNumber: '0123456789',
    payoutBankAccountName: 'CONG TY BINH AN',
  };
  for (const [name, value] of Object.entries(text)) form.append(name, value);
  const pdf = new Blob([new TextEncoder().encode('%PDF-1.7\n%e2e\n')], { type: 'application/pdf' });
  const png = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])], { type: 'image/png' });
  form.append('businessLicenseFiles', pdf, 'dang-ky-kinh-doanh.pdf');
  form.append('lotLegalProofFiles', pdf, 'hop-dong-thue-mat-bang.pdf');
  form.append('idCardFrontFiles', png, 'cccd-mat-truoc.png');
  form.append('idCardBackFiles', png, 'cccd-mat-sau.png');
  return form;
}

/** Tài xế hoàn tất 1 lượt gửi xe rồi đánh giá → trả về id đánh giá (đầu vào cho luồng kiểm duyệt US-094). */
async function newReview(api: { as(role: 'driver' | 'owner' | 'staff'): Promise<Api> }, rating: number, comment: string) {
  const driver = await api.as('driver');
  const booking = await completedBooking(driver, await api.as('owner'), await api.as('staff'));
  const res = await driver.post('/api/v1/reviews', { bookingCode: booking.code, rating, comment });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.id as number;
}

// Luồng nghiệm thu 3 – Chủ bãi & Admin: phân quyền, tranh chấp, kiểm duyệt đánh giá, audit.
test.describe.serial('Luồng 3 – Chủ bãi & Admin', () => {
  test('API cần đăng nhập trả 401, sai vai trò trả 403 (US-102)', async ({ api }) => {
    expect((await api.anonymous.get('/api/v1/reviews/reported')).status).toBe(401);
    expect((await api.anonymous.post('/api/v1/reviews/1/owner-reply', { reply: 'Cảm ơn bạn đã góp ý.' })).status).toBe(401);
    const driver = await api.as('driver');
    expect((await driver.get('/api/v1/reviews/reported')).status).toBe(403);
    expect((await driver.get('/api/v1/admin/audit-logs')).status).toBe(403);
    expect((await driver.get(`/api/v1/complaints/${DISPUTE_AWAITING_OWNER}/owner-view`)).status).toBe(403);
  });

  test('chủ bãi chỉ xem được tranh chấp của bãi mình (US-089)', async ({ api }) => {
    const view = await (await api.as('owner')).get(`/api/v1/complaints/${DISPUTE_AWAITING_OWNER}/owner-view`);
    expect(view.status).toBe(200);
    expect(view.body.status).toBe('AwaitingOwner');
    expect(Date.parse(view.body.ownerResponseDueAtUtc)).toBeGreaterThan(Date.now());

    const otherOwner = await (await api.as('ownerTsn')).get(`/api/v1/complaints/${DISPUTE_AWAITING_OWNER}/owner-view`);
    expect(otherOwner.status).toBe(404);
  });

  test('chủ bãi phản hồi tranh chấp kèm bằng chứng, chỉ 1 lần (US-089)', async ({ api }) => {
    const owner = await api.as('owner');
    const url = `/api/v1/complaints/${DISPUTE_AWAITING_OWNER}/owner-response`;
    const res = await owner.post(url, {
      response: 'Log cổng cho thấy xe ra lúc 11:52, đúng giờ tính phí. Đính kèm log check-out.',
      evidenceUrls: ['https://cdn.example.com/e2e/gate-log.pdf'],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.status).toBe('OwnerResponded');

    expect((await owner.post(url, { response: 'Phản hồi bổ sung lần hai.' })).status).toBe(409);
    expect((await owner.get('/api/v1/complaints/payout-holds')).status).toBe(200);
  });

  test('tài xế đăng ký làm chủ bãi, Admin duyệt → cùng tài khoản có thêm quyền chủ bãi (US-053, US-116)', async ({ api }) => {
    const applicant = await api.as('applicant');
    const admin = await api.as('admin');
    const taxCode = `09${Math.floor(10_000_000 + Math.random() * 89_999_999)}`;

    const submit = await applicant.postMultipart('/api/v1/admin/partner-registrations', partnerForm(taxCode));
    expect(submit.status, JSON.stringify(submit.body)).toBe(201);
    expect(submit.body.status).toBe('Submitted');
    const code: string = submit.body.code;
    // 1 tài khoản chỉ có 1 hồ sơ đang xử lý.
    expect((await applicant.postMultipart('/api/v1/admin/partner-registrations', partnerForm(`${taxCode.slice(0, -1)}7`))).status).toBe(409);

    const mine = await applicant.get('/api/v1/admin/partner-registrations/mine');
    expect(mine.body.map((a: any) => a.code)).toContain(code);
    // Giấy tờ pháp lý chỉ Admin thẩm định.
    expect((await applicant.get(`/api/v1/admin/partner-applications?search=${code}`)).status).toBe(403);

    const page = await admin.get(`/api/v1/admin/partner-applications?search=${code}`);
    expect(page.status).toBe(200);
    const id: number = page.body.items[0].id;
    expect((await admin.get(`/api/v1/admin/partner-applications/${id}/documents`)).body).toHaveLength(4);
    expect((await admin.post(`/api/v1/admin/partner-applications/${id}/start-review`)).status).toBe(200);

    const approve = await admin.post(`/api/v1/admin/partner-applications/${id}/issue-account`, {
      bank: { bin: '970436', name: 'Vietcombank', accountNumber: '0123456789', accountName: 'TRAN THI BINH' },
    });
    expect(approve.status, JSON.stringify(approve.body)).toBe(200);
    expect(approve.body.status).toBe('Activated');
    expect(approve.body.createdUserId).toBe(ACCOUNTS.applicant.userId);

    // Đăng nhập lại: token của chính tài khoản đó mang cả Driver lẫn LotOwner.
    const tokens = await login(await request.newContext({ baseURL: GATEWAY_URL }), 'applicant', true);
    const claims = JSON.parse(Buffer.from(tokens.accessToken.split('.')[1], 'base64url').toString());
    const roles = [claims.role ?? claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role']].flat();
    expect(roles).toEqual(expect.arrayContaining(['Driver', 'LotOwner']));
    expect(Number(claims.OwnerProfileId)).toBe(approve.body.createdOwnerProfileId);
  });

  test('chủ bãi phán quyết tranh chấp 1 lần, người khác không phán quyết được (US-090)', async ({ api }) => {
    const owner = await api.as('owner');
    const url = `/api/v1/complaints/${DISPUTE_AWAITING_OWNER}/rulings`;
    const ruling = {
      decision: 'RejectComplaint',
      reason: 'Log cổng khớp giờ tính phí, không có căn cứ hoàn tiền cho khiếu nại này.',
    };

    expect((await (await api.as('driver')).post(url, ruling)).status).toBe(403);
    expect((await (await api.as('ownerTsn')).post(url, ruling)).status).toBe(404);
    expect((await owner.post(url, { ...ruling, reason: 'quá ngắn' })).status).toBe(400);

    const res = await owner.post(url, ruling);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.status).toBe('Rejected');
    expect((await owner.post(url, { ...ruling, decision: 'ForceRefund', refundAmount: 10_000 })).status).toBe(409);
  });

  test('chủ bãi phản hồi công khai 1 lần, chủ bãi khác không thao tác được (US-094 AC1)', async ({ api }) => {
    const reviewId = await newReview(api, 2, 'E2E: bãi chật, nhân viên hướng dẫn chậm.');
    const owner = await api.as('owner');
    const reply = 'Cảm ơn anh, bãi đã bổ sung nhân viên giờ cao điểm.';

    const res = await owner.post(`/api/v1/reviews/${reviewId}/owner-reply`, { reply });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.ownerReply).toBe(reply);
    expect((await owner.post(`/api/v1/reviews/${reviewId}/owner-reply`, { reply: 'Phản hồi lần hai.' })).status).toBe(409);
    expect((await (await api.as('ownerTsn')).post(`/api/v1/reviews/${reviewId}/owner-reply`, { reply })).status).toBe(404);

    const lot = await api.anonymous.get(`/api/v1/reviews?parkingLotId=${LOT_VINCOM.id}`);
    expect(lot.body.latest.find((r: any) => r.id === reviewId)?.ownerReply).toBe(reply);
  });

  test('chủ bãi khiếu nại đánh giá, chỉ Admin được gỡ (US-094 AC2)', async ({ api }) => {
    const reviewId = await newReview(api, 1, 'E2E: đánh giá cần kiểm duyệt.');
    const owner = await api.as('owner');
    const admin = await api.as('admin');

    const report = await owner.post(`/api/v1/reviews/${reviewId}/report`, {
      reason: 'Tài xế không đỗ tại bãi vào ngày được đánh giá.',
    });
    expect(report.status, JSON.stringify(report.body)).toBe(200);
    expect(report.body.isReported).toBe(true);
    expect(report.body.isHidden).toBe(false);
    expect((await owner.post(`/api/v1/reviews/${reviewId}/hide`, { reason: 'Chủ bãi tự gỡ đánh giá.' })).status).toBe(403);

    const queue = await admin.get('/api/v1/reviews/reported');
    expect(queue.status).toBe(200);
    expect(queue.body.map((r: any) => r.id)).toContain(reviewId);

    const hide = await admin.post(`/api/v1/reviews/${reviewId}/hide`, { reason: 'Nội dung sai sự thật, đã đối chiếu log cổng.' });
    expect(hide.status, JSON.stringify(hide.body)).toBe(200);
    expect(hide.body.isHidden).toBe(true);

    const lot = await api.anonymous.get(`/api/v1/reviews?parkingLotId=${LOT_VINCOM.id}`);
    expect(lot.body.latest.map((r: any) => r.id)).not.toContain(reviewId);
  });

  test('Admin bác khiếu nại → đánh giá vẫn hiển thị (US-094 AC2)', async ({ api }) => {
    const reviewId = await newReview(api, 3, 'E2E: đánh giá đúng trải nghiệm thực tế.');
    const admin = await api.as('admin');
    await (await api.as('owner')).post(`/api/v1/reviews/${reviewId}/report`, { reason: 'Chủ bãi cho rằng nội dung chưa chính xác.' });

    const dismiss = await admin.post(`/api/v1/reviews/${reviewId}/dismiss-report`, { reason: 'Đánh giá đúng với trải nghiệm thực tế.' });
    expect(dismiss.status, JSON.stringify(dismiss.body)).toBe(200);
    expect(dismiss.body.isReported).toBe(false);
    expect(dismiss.body.isHidden).toBe(false);
    expect((await admin.get('/api/v1/reviews/reported')).body.map((r: any) => r.id)).not.toContain(reviewId);
  });

  test('Admin xem audit log (US-100)', async ({ api }) => {
    const res = await (await api.as('admin')).get('/api/v1/admin/audit-logs');
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items[0]).toHaveProperty('action');
  });
});
