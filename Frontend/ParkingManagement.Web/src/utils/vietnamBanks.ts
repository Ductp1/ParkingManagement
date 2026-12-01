/**
 * US-116: tài khoản nhận tiền của đối tác – danh sách ngân hàng + luật kiểm tra (cùng BankAccount của AdminService, server vẫn là chuẩn).
 * `bin` và `name` chép từ bin / shortName của https://api.vietqr.io/v2/banks (2026-11-29). Ngân hàng ngoài danh sách chọn "Khác" và gõ tay.
 */
export const VIETNAM_BANKS: ReadonlyArray<{ bin: string; name: string }> = [
  { bin: '970425', name: 'ABBANK' },
  { bin: '970416', name: 'ACB' },
  { bin: '970405', name: 'Agribank' },
  { bin: '970409', name: 'BacABank' },
  { bin: '970438', name: 'BaoVietBank' },
  { bin: '970418', name: 'BIDV' },
  { bin: '970431', name: 'Eximbank' },
  { bin: '970437', name: 'HDBank' },
  { bin: '970452', name: 'KienLongBank' },
  { bin: '970449', name: 'LPBank' },
  { bin: '970422', name: 'MBBank' },
  { bin: '970426', name: 'MSB' },
  { bin: '970428', name: 'NamABank' },
  { bin: '970448', name: 'OCB' },
  { bin: '970412', name: 'PVcomBank' },
  { bin: '970403', name: 'Sacombank' },
  { bin: '970429', name: 'SCB' },
  { bin: '970440', name: 'SeABank' },
  { bin: '970443', name: 'SHB' },
  { bin: '970424', name: 'ShinhanBank' },
  { bin: '970407', name: 'Techcombank' },
  { bin: '970423', name: 'TPBank' },
  { bin: '970441', name: 'VIB' },
  { bin: '970427', name: 'VietABank' },
  { bin: '970454', name: 'VietCapitalBank' },
  { bin: '970436', name: 'Vietcombank' },
  { bin: '970415', name: 'VietinBank' },
  { bin: '970432', name: 'VPBank' },
  { bin: '970457', name: 'Woori' },
];

export const BANK_BIN = /^\d{6}$/;
export const BANK_ACCOUNT_NUMBER = /^\d{6,30}$/;

export interface BankAccountValue {
  bin: string;
  name: string;
  accountNumber: string;
  accountName: string;
}

/** Ngân hàng đã chọn có trong danh sách (đúng cả BIN lẫn tên) – không thì giao diện hiện ở "Khác". */
export const isListedBank = (v: Pick<BankAccountValue, 'bin' | 'name'>) => VIETNAM_BANKS.some((b) => b.bin === v.bin && b.name === v.name);

/** Lỗi tiếng Việt cho trang công khai; `bank` gộp BIN + tên vì chọn từ danh sách thì điền cả hai. */
export const bankAccountProblems = (v: BankAccountValue) => ({
  bank:
    !v.bin.trim() && !v.name.trim()
      ? 'Vui lòng chọn ngân hàng nhận tiền'
      : !BANK_BIN.test(v.bin.trim())
        ? 'Mã BIN ngân hàng phải gồm 6 chữ số'
        : !v.name.trim()
          ? 'Vui lòng nhập tên ngân hàng'
          : undefined,
  accountNumber: !v.accountNumber.trim()
    ? 'Vui lòng nhập số tài khoản'
    : !BANK_ACCOUNT_NUMBER.test(v.accountNumber.trim())
      ? 'Số tài khoản phải gồm 6–30 chữ số'
      : undefined,
  accountName: !v.accountName.trim() ? 'Vui lòng nhập tên chủ tài khoản' : undefined,
});

/** "••••••6789" ở bước Xem lại. */
export const maskAccountNumber = (value: string) => value.replace(/.(?=.{4})/g, '•');
