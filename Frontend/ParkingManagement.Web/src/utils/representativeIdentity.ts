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
