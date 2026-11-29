import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { isListedBank, VIETNAM_BANKS, type BankAccountValue } from '@/utils/vietnamBanks';
import { Field, TextInput } from './ui';
import { inputClass, messageId } from './styles';

const OTHER = '__other__';

/**
 * US-116: 4 trường tài khoản nhận tiền ở trang công khai (đăng ký + bổ sung hồ sơ). Chọn ngân hàng thì BIN + tên tự điền;
 * "Khác" mở hai ô gõ tay. Id ô: `${id}`, `${id}AccountNumber`, `${id}AccountName`.
 */
export function BankFields({
  id,
  value,
  onChange,
  errors,
  disabled,
}: {
  id: string;
  value: BankAccountValue;
  onChange: (patch: Partial<BankAccountValue>) => void;
  errors: { bank?: string; accountNumber?: string; accountName?: string };
  disabled?: boolean;
}) {
  const [pickedOther, setPickedOther] = useState(false);
  const other = pickedOther || (Boolean(value.bin || value.name) && !isListedBank(value));
  const invalid = { 'aria-invalid': errors.bank ? true : undefined, 'aria-describedby': errors.bank ? messageId(id) : undefined };
  return (
    <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
      <div className="min-w-0 sm:col-span-2">
        <Field id={id} label="Ngân hàng" required error={errors.bank} helper={!other && value.bin ? `Mã BIN ${value.bin}` : undefined}>
          <div className="relative">
            <select
              id={id}
              className={`${inputClass(errors.bank)} appearance-none pr-10`}
              value={other ? OTHER : value.bin}
              disabled={disabled}
              aria-required
              {...invalid}
              onChange={(e) => {
                const bank = VIETNAM_BANKS.find((b) => b.bin === e.target.value);
                setPickedOther(e.target.value === OTHER);
                onChange({ bin: bank?.bin ?? '', name: bank?.name ?? '' });
              }}
            >
              <option value="">Chọn ngân hàng</option>
              {VIETNAM_BANKS.map((b) => (
                <option key={b.bin} value={b.bin}>
                  {b.name}
                </option>
              ))}
              <option value={OTHER}>Khác</option>
            </select>
            <ChevronDown size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-(--admin-text-secondary)" />
          </div>
        </Field>
      </div>
      {other && (
        <>
          <TextInput
            id={`${id}Bin`}
            label="Mã BIN"
            required
            inputMode="numeric"
            placeholder="6 chữ số"
            value={value.bin}
            onChange={(e) => {
              // Giữ hai ô gõ tay khi BIN + tên đang gõ trùng một mục trong danh sách.
              setPickedOther(true);
              onChange({ bin: e.target.value.replace(/\D/g, '').slice(0, 6) });
            }}
            disabled={disabled}
          />
          <TextInput
            id={`${id}Name`}
            label="Tên ngân hàng"
            required
            maxLength={100}
            value={value.name}
            onChange={(e) => {
              setPickedOther(true);
              onChange({ name: e.target.value });
            }}
            disabled={disabled}
          />
        </>
      )}
      <TextInput
        id={`${id}AccountNumber`}
        label="Số tài khoản"
        required
        inputMode="numeric"
        autoComplete="off"
        placeholder="6–30 chữ số"
        value={value.accountNumber}
        onChange={(e) => onChange({ accountNumber: e.target.value.replace(/\D/g, '').slice(0, 30) })}
        error={errors.accountNumber}
        disabled={disabled}
      />
      <TextInput
        id={`${id}AccountName`}
        label="Tên chủ tài khoản"
        required
        autoComplete="off"
        maxLength={200}
        helper="Viết đúng như trên tài khoản"
        value={value.accountName}
        onChange={(e) => onChange({ accountName: e.target.value })}
        error={errors.accountName}
        disabled={disabled}
      />
    </div>
  );
}
