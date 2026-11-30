import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { cardExpiry, issuePlaceFor } from './representativeIdentity';

/**
 * Plan "Quét QR CCCD": mã QR mặt trước CCCD gắn chip là chuỗi phân cách bằng "|":
 *   số CCCD | số CMND cũ | họ tên | ngày sinh ddMMyyyy | giới tính | nơi thường trú | ngày cấp ddMMyyyy
 * Thẻ mới có thể thêm phần ở cuối → nhận ít nhất 7 phần, bỏ qua phần thừa. Một phần sai định dạng → không điền gì.
 * Đọc hoàn toàn trên máy người dùng (zxing-wasm); QR không phải bằng chứng xác thực – server vẫn kiểm từng trường, Admin đối chiếu ảnh.
 */
export interface CitizenCardData {
  idNumber: string;
  fullName: string;
  /** yyyy-MM-dd */
  dateOfBirth: string;
  gender: 'Nam' | 'Nữ';
  address: string;
  /** yyyy-MM-dd */
  issueDate: string;
  /** Suy từ ngày cấp (trước / từ 01/07/2024). */
  issuePlace: string;
  /** yyyy-MM-dd; '' = không thời hạn. */
  expiryDate: string;
}

const toIsoDate = (ddMMyyyy: string): string | null => {
  if (!/^\d{8}$/.test(ddMMyyyy)) return null;
  const iso = `${ddMMyyyy.slice(4)}-${ddMMyyyy.slice(2, 4)}-${ddMMyyyy.slice(0, 2)}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
};

export const parseCitizenCardQr = (text: string): CitizenCardData | null => {
  const parts = text.split('|').map((p) => p.trim());
  if (parts.length < 7) return null;
  const [idNumber, , fullName, birth, gender, address, issued] = parts;
  const dateOfBirth = toIsoDate(birth);
  const issueDate = toIsoDate(issued);
  if (!/^\d{12}$/.test(idNumber) || fullName.length < 2 || !dateOfBirth || !issueDate) return null;
  if (gender !== 'Nam' && gender !== 'Nữ') return null;
  if (address.length < 5 || issueDate <= dateOfBirth) return null;
  return {
    idNumber,
    fullName,
    dateOfBirth,
    gender,
    address: address.replace(/\s+/g, ' '),
    issueDate,
    issuePlace: issuePlaceFor(issueDate) ?? '',
    expiryDate: cardExpiry(dateOfBirth, issueDate) ?? '',
  };
};

/**
 * Cảnh báo (không chặn): thẻ hết hạn; chữ số thứ 4 của số CCCD (thế kỷ + giới tính: 0/1 = 1900s nam/nữ, 2/3 = 2000s) hoặc
 * chữ số 5–6 (2 số cuối năm sinh) không khớp ngày sinh / giới tính.
 */
export const citizenCardWarnings = (
  card: Pick<CitizenCardData, 'idNumber' | 'dateOfBirth' | 'gender' | 'expiryDate'>,
  today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
): string[] => {
  const warnings: string[] = [];
  if (card.expiryDate && card.expiryDate < today) warnings.push('Thẻ CCCD đã hết hạn – vui lòng dùng thẻ còn hạn.');
  if (/^\d{12}$/.test(card.idNumber) && /^\d{4}-/.test(card.dateOfBirth)) {
    const year = Number(card.dateOfBirth.slice(0, 4));
    const century = Math.floor((year - 1900) / 100);
    const expectedDigit = century * 2 + (card.gender === 'Nữ' ? 1 : 0);
    if (card.gender && Number(card.idNumber[3]) !== expectedDigit)
      warnings.push('Số CCCD không khớp thế kỷ sinh / giới tính – kiểm tra lại số CCCD.');
    if (card.idNumber.slice(4, 6) !== card.dateOfBirth.slice(2, 4)) warnings.push('Số CCCD không khớp năm sinh – kiểm tra lại số CCCD.');
  }
  return warnings;
};

/**
 * Đọc QR trong ảnh (không gửi ảnh đi đâu). null = không thấy QR đọc được.
 * Dùng zxing-wasm vì jsQR không tìm ra QR CCCD trong ảnh chụp điện thoại (QR nhỏ trên nền hoa văn).
 */
export const readQrText = async (file: File): Promise<string | null> => {
  const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader');
  // Mặc định thư viện tải .wasm từ CDN; ở đây phục vụ cùng nguồn với trang.
  prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path) } });
  const [found] = await readBarcodes(file, { formats: ['QRCode'], tryHarder: true, maxNumberOfSymbols: 1 });
  // QR CCCD là UTF-8 không khai bảng mã: tự giải mã từ byte để dấu tiếng Việt không bị đoán sai.
  return found ? new TextDecoder().decode(found.bytes) : null;
};

export type CitizenCardScan =
  | { status: 'ok'; card: CitizenCardData }
  | { status: 'notFound' }
  | { status: 'invalid' };

/** Quét một ảnh CCCD: đọc QR rồi tách chuỗi. */
export const scanCitizenCard = async (file: File): Promise<CitizenCardScan> => {
  const text = await readQrText(file).catch(() => null);
  if (!text) return { status: 'notFound' };
  const card = parseCitizenCardQr(text);
  return card ? { status: 'ok', card } : { status: 'invalid' };
};
