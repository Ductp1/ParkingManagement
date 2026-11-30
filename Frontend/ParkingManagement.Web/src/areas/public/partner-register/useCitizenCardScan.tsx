import { useState, type ReactNode } from 'react';
import { citizenCardWarnings, scanCitizenCard, type CitizenCardData } from '@/utils/citizenCardQr';
import type { RegistrationForm } from './registrationForm';
import { Notice } from './ui';

/** Ô có thể tự điền từ QR (khóa = tên trường của RegistrationForm). */
export type CardField =
  | 'legalRepresentativeName'
  | 'legalRepresentativeIdNumber'
  | 'legalRepresentativeDateOfBirth'
  | 'legalRepresentativeGender'
  | 'legalRepresentativeAddress'
  | 'legalRepresentativeIdIssueDate'
  | 'legalRepresentativeIdIssuePlace'
  | 'legalRepresentativeIdExpiryDate';

const CARD_FIELDS: Record<CardField, (c: CitizenCardData) => string> = {
  legalRepresentativeName: (c) => c.fullName,
  legalRepresentativeIdNumber: (c) => c.idNumber,
  legalRepresentativeDateOfBirth: (c) => c.dateOfBirth,
  legalRepresentativeGender: (c) => c.gender,
  legalRepresentativeAddress: (c) => c.address,
  legalRepresentativeIdIssueDate: (c) => c.issueDate,
  legalRepresentativeIdIssuePlace: (c) => c.issuePlace,
  legalRepresentativeIdExpiryDate: (c) => c.expiryDate,
};

type ScanState =
  | { status: 'idle' | 'reading' | 'notFound' | 'invalid' }
  | { status: 'ok'; filled: CardField[]; warnings: string[] };

/**
 * Plan "Quét QR CCCD": chọn ảnh CCCD là đọc QR ngay trên máy (ảnh không gửi đi đâu ngoài lúc nộp hồ sơ) rồi điền các ô được phép.
 * - `allow`: trang bổ sung hồ sơ chỉ điền ô đang mở.
 * - "Người đại diện là tôi" mà tên trên thẻ khác họ tên bước 1 → cảnh báo, không ghi đè tên.
 */
export function useCitizenCardScan({
  apply,
  allow = () => true,
  applicantName,
  representativeIsMe,
  inputId = (field) => `pr-${field}`,
}: {
  apply: (patch: Partial<RegistrationForm>) => void;
  allow?: (field: CardField) => boolean;
  applicantName?: string;
  representativeIsMe?: boolean;
  /** id của ô nhập trên trang – để tô sáng ô vừa điền. */
  inputId?: (field: CardField) => string;
}): { scan: (file: File) => void; slot: ReactNode; reset: () => void } {
  const [state, setState] = useState<ScanState>({ status: 'idle' });

  const scan = (file: File) => {
    setState((prev) => (prev.status === 'ok' ? prev : { status: 'reading' }));
    void scanCitizenCard(file).then((result) => {
      if (result.status !== 'ok') {
        // Mặt sau không có QR: giữ kết quả đã đọc được từ mặt trước.
        setState((prev) => (prev.status === 'ok' ? prev : { status: result.status }));
        return;
      }
      const card = result.card;
      const warnings = citizenCardWarnings(card);
      const fields = (Object.keys(CARD_FIELDS) as CardField[]).filter((f) => allow(f));
      const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('vi') === b.trim().toLocaleLowerCase('vi');
      const keepName = representativeIsMe && applicantName && !sameName(applicantName, card.fullName);
      if (keepName) warnings.push(`Tên trên thẻ (${card.fullName}) khác họ tên người đăng ký – kiểm tra lại "Người đại diện là tôi".`);
      const filled = fields.filter((f) => !(f === 'legalRepresentativeName' && (keepName || representativeIsMe)));
      const patch: Partial<RegistrationForm> = Object.fromEntries(filled.map((f) => [f, CARD_FIELDS[f](card)]));
      if (filled.includes('legalRepresentativeIdExpiryDate')) patch.legalRepresentativeIdExpiryEdited = false;
      apply(patch);
      setState({ status: 'ok', filled, warnings });
    });
  };

  const slot =
    state.status === 'idle' ? null : state.status === 'reading' ? (
      <Notice tone="info" title="Đang đọc mã QR trên CCCD…" role="status" />
    ) : state.status === 'ok' ? (
      <Notice tone={state.warnings.length ? 'warning' : 'success'} title={`Đã điền ${state.filled.length} ô từ mã QR – vui lòng kiểm tra lại`} role="status">
        {/* Tô sáng các ô vừa điền. */}
        {state.filled.length > 0 && <style>{`${state.filled.map((f) => `#${inputId(f)}`).join(',')}{background-color:var(--admin-surface-selected)}`}</style>}
        {state.warnings.length > 0 && (
          <ul className="m-0 list-disc pl-4">
            {state.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </Notice>
    ) : (
      <Notice tone="info" title={state.status === 'notFound' ? 'Không đọc được mã QR trong ảnh' : 'Mã QR không phải CCCD hợp lệ'} role="status">
        Bạn có thể nhập tay các ô bên dưới, hoặc chụp lại mặt có mã QR (mặt trước thẻ CCCD gắn chip, mặt sau thẻ Căn cước mới): cận thẻ, rõ nét, đủ sáng, không lóa.
      </Notice>
    );

  return { scan, slot, reset: () => setState({ status: 'idle' }) };
}
