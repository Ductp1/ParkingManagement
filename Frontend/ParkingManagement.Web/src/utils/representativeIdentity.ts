/** US-116: số CCCD + ngày sinh người đại diện – cùng luật với RepresentativeIdentity (AdminService). Server vẫn là chuẩn. */
export const isCitizenId = (value: string) => /^\d{12}$/.test(value.replace(/\s/g, ''));

/** Ngày sinh muộn nhất còn đủ 18 tuổi (yyyy-MM-dd, theo giờ Việt Nam). */
export const latestAdultBirthDate = (now = new Date()) => {
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  return `${Number(today.slice(0, 4)) - 18}${today.slice(4)}`;
};

export const isAdultBirthDate = (value: string, now = new Date()) => {
  const latest = latestAdultBirthDate(now);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= latest && value >= `${Number(latest.slice(0, 4)) - 102}${latest.slice(4)}`;
};

/** "yyyy-MM-dd" → "dd/MM/yyyy". */
export const formatBirthDate = (value: string) => value.split('-').reverse().join('/');

export const maskCitizenId = (value: string) => value.replace(/\s/g, '').replace(/.(?=.{4})/g, '•');

// ---------- Thông tin thẻ CCCD (QR mặt trước hoặc nhập tay) ----------

export const GENDERS = ['Nam', 'Nữ'] as const;

/** Hai cơ quan cấp CCCD gắn chip theo thời kỳ; ngoài hai giá trị này người dùng chọn "Khác" và gõ tay. */
export const ISSUE_PLACES = ['Cục Cảnh sát quản lý hành chính về trật tự xã hội', 'Bộ Công an'] as const;

/** Thẻ cấp trước 01/07/2024 (Luật Căn cước 2023 có hiệu lực) ghi Cục C06, từ ngày đó ghi Bộ Công an. Chỉ dùng để gợi ý. */
export const issuePlaceFor = (issueDate: string): string | null =>
  /^\d{4}-\d{2}-\d{2}$/.test(issueDate) ? (issueDate < '2024-07-01' ? ISSUE_PLACES[0] : ISSUE_PLACES[1]) : null;

const CARD_RENEWAL_AGES = [14, 25, 40, 60];

/**
 * Hạn thẻ (Luật Căn cước 2023 Điều 21): đổi thẻ khi đủ 14, 25, 40, 60 tuổi; thẻ cấp trong vòng 2 năm trước mốc
 * thì dùng tới mốc kế tiếp. Không còn mốc → null ("Không thời hạn"). Ngày yyyy-MM-dd; sinh 29/02 lấy 28/02 năm không nhuận.
 */
export const cardExpiry = (birthDate: string, issueDate: string): string | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || !/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) return null;
  const [y, m, d] = birthDate.split('-').map(Number);
  for (const age of CARD_RENEWAL_AGES) {
    const year = y + age;
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
    const day = m === 2 && d === 29 && !leap ? 28 : d;
    const milestone = `${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const twoYearsBefore = `${year - 2}-${milestone.slice(5)}`;
    if (issueDate < twoYearsBefore) return milestone;
  }
  return null;
};

/** Nơi thường trú hợp lệ để gửi: 5–300 ký tự sau khi gộp khoảng trắng (cùng luật server). */
export const isResidence = (value: string) => {
  const text = value.trim().replace(/\s+/g, ' ');
  return text.length >= 5 && text.length <= 300;
};
