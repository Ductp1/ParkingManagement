import type { OwnerPartnerDocumentsDto, PartnerDocumentDto } from '@/types/partnerDocuments';

/** "Số 12, Đường Lê Lợi" ≈ "so 12 duong le loi": bỏ dấu, hoa/thường, dấu câu và khoảng trắng thừa. */
export const normalizeAddress = (address: string): string =>
  address
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Bãi trùng địa chỉ bãi đã khai khi đăng ký đối tác → dùng lại được giấy tờ pháp lý mặt bằng (Q7).
 * Địa chỉ bãi có thể ghi thêm phường / tỉnh phía sau nên chấp nhận một chuỗi là phần đầu của chuỗi kia.
 * shortcut: so chuỗi, không geocode – Admin vẫn đối chiếu bằng mắt trong KYB review.
 */
export const sameLotAddress = (lotAddress: string, declaredAddress: string): boolean => {
  const a = normalizeAddress(lotAddress);
  const b = normalizeAddress(declaredAddress);
  if (!a || !b) return false;
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
};

export const PARTNER_DOCUMENT_LABELS: Record<string, string> = {
  BusinessLicense: 'Giấy chứng nhận ĐKKD',
  IdCardFront: 'CCCD người đại diện – mặt trước',
  IdCardBack: 'CCCD người đại diện – mặt sau',
  LotLegalProof: 'Pháp lý mặt bằng',
};

/** Giấy tờ dùng cho KYB của bãi này: ĐKKD + CCCD luôn; pháp lý mặt bằng chỉ khi bãi trùng địa chỉ đã khai. */
export const reusablePartnerDocuments = (docs: OwnerPartnerDocumentsDto | null | undefined, lotAddress: string): PartnerDocumentDto[] =>
  (docs?.documents ?? []).filter((d) => d.documentType !== 'LotLegalProof' || sameLotAddress(lotAddress, docs!.primaryLotAddress));

export const hasPartnerBusinessLicense = (docs: OwnerPartnerDocumentsDto | null | undefined): boolean =>
  !!docs?.documents.some((d) => d.documentType === 'BusinessLicense');
