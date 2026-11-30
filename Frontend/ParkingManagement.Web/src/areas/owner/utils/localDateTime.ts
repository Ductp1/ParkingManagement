/**
 * Giá trị cho <input type="datetime-local"> theo giờ máy người dùng.
 * Không dùng toISOString().slice(0, 16): đó là giờ UTC, nạp vào ô rồi lưu lại sẽ lệch múi giờ (−7h ở VN) mỗi lần lưu.
 */
export const toLocalDateTimeInput = (utc: string | Date): string => {
  const d = new Date(utc);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
