import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OwnerKybPage } from './OwnerKybPage';

const h = vi.hoisted(() => ({ lots: vi.fn(), kyb: vi.fn(), partner: vi.fn(), saveDraft: vi.fn(), rateCards: vi.fn() }));
vi.mock('@/store', () => ({ useAppSelector: () => ({ user: { ownerProfileId: 9 } }) }));
vi.mock('@/api/ownerLotsApi', () => ({ ownerLotsApi: { getMyLots: h.lots } }));
vi.mock('@/api/ownerKybApi', () => ({
  ownerKybApi: { getKybApplication: h.kyb, getPartnerDocuments: h.partner, saveDraft: h.saveDraft, partnerDocumentFileUrl: () => '' },
}));
vi.mock('@/api/ownerPricingApi', () => ({ ownerPricingApi: { getRateCardsByLot: h.rateCards } }));
vi.mock('@/utils/authorizedFile', () => ({ useAuthorizedFileUrl: () => ({ src: null, failed: false }), openAuthorizedFile: vi.fn() }));

const lot = { id: 12, name: 'Bãi Mẫu', address: '1 Đường Mẫu', totalSlots: 60, status: 'PendingApproval', latitude: 10.85, longitude: 106.84 };
const draft = {
  id: 3, parkingLotId: 12, status: 'Draft', businessLicenseUrl: '/f/license_a.pdf', fireSafetyCertificateUrl: '/f/pccc_a.pdf',
  sitePhotoUrls: ['/f/photo_a.jpg'], photoLatitude: null, photoLongitude: null, fieldSurveyRequired: true, fieldSurveyAtUtc: null,
  fieldSurveyNote: null, submittedAtUtc: null, reviewedAtUtc: null, rejectReason: null,
};

function Url() {
  return <output data-testid="url">{useLocation().search}</output>;
}
const open = (search = '?lotId=12') =>
  render(
    <MemoryRouter initialEntries={[`/owner/kyb${search}`]}>
      <OwnerKybPage />
      <Url />
    </MemoryRouter>,
  );

describe('OwnerKybPage – giữ tiến độ hồ sơ', () => {
  beforeEach(() => {
    h.lots.mockResolvedValue([lot]);
    h.kyb.mockResolvedValue(draft);
    h.partner.mockResolvedValue(null);
    h.rateCards.mockResolvedValue([]);
    h.saveDraft.mockImplementation((_id, body) => Promise.resolve({ ...draft, ...body, sitePhotoUrls: body.sitePhotoUrls ?? draft.sitePhotoUrls }));
  });
  afterEach(() => {
    cleanup();
    Object.values(h).forEach((f) => f.mockReset());
  });

  it('opens a saved draft at the first unfinished step and keeps it in the address', async () => {
    open();

    expect(await screen.findByText('Bước 3 trên 4')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe('?lotId=12&step=3'));
    expect(screen.getByRole('link', { name: 'Thiết kế sơ đồ bãi →' }).getAttribute('href')).toBe('/owner/lots/12/layout?from=kyb');
    expect(h.saveDraft).not.toHaveBeenCalled();
  });

  it('honours the requested step when the earlier steps are complete', async () => {
    open('?lotId=12&step=2');

    expect(await screen.findByText('Bước 2 trên 4')).toBeTruthy();
  });

  it('does not jump past an unfinished step', async () => {
    h.kyb.mockResolvedValue({ ...draft, fireSafetyCertificateUrl: null });
    open('?lotId=12&step=3');

    await screen.findByText('Bước 1 trên 4');
    await waitFor(() => expect(screen.getByTestId('url').textContent).toBe('?lotId=12&step=1'));
  });

  it('saves a removed photo straight away without clearing the other documents', async () => {
    open('?lotId=12&step=2');
    await screen.findByText('Bước 2 trên 4');

    fireEvent.click(screen.getByRole('button', { name: /Xóa ảnh/ }));

    await waitFor(() => expect(h.saveDraft).toHaveBeenCalledTimes(1), { timeout: 3000 });
    expect(h.saveDraft.mock.calls[0][1]).toMatchObject({
      sitePhotoUrls: [],
      businessLicenseUrl: '/f/license_a.pdf',
      fireSafetyCertificateUrl: '/f/pccc_a.pdf',
    });
  });
});
