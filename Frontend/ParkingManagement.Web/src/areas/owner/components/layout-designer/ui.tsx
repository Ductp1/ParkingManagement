import { useEffect, useId, useRef, type ReactNode } from 'react';
import { LAYOUT_COLORS, type LayoutColorKey } from '@/areas/admin/pages/operations/lots/layout/layoutModel';
import { COLOR_LABELS } from './ownerLayoutText';
import { buttonClass, inputClass, labelClass } from './styles';

export function Alert({ tone, children }: { tone: 'error' | 'warning' | 'info' | 'success'; children: ReactNode }) {
  const style = {
    error: 'border-rose-200 bg-rose-50 text-rose-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    info: 'border-blue-200 bg-blue-50 text-blue-900',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-xl border px-4 py-3 text-sm ${style}`}>
      {children}
    </div>
  );
}

export function Select({
  label,
  value,
  onChange,
  options,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [value: string, label: string][];
  placeholder?: string;
}) {
  return (
    <label className={labelClass}>
      {label}
      <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
        {(placeholder !== undefined || !value) && <option value="">{placeholder ?? 'Chọn…'}</option>}
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Hộp thoại xác nhận dùng <dialog> của trình duyệt (giữ focus, đóng bằng Esc). */
export function ConfirmDialog({
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = 'Hủy',
  danger = false,
  disabled = false,
  busy = false,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  disabled?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    // jsdom chưa có showModal.
    if (typeof ref.current?.showModal === 'function') ref.current.showModal();
    else ref.current?.setAttribute('open', '');
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      className="m-auto w-[min(560px,calc(100vw-2rem))] rounded-3xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl backdrop:bg-slate-950/60"
    >
      <h2 id={titleId} className="text-base font-extrabold">
        {title}
      </h2>
      <p className="mt-1 text-sm text-slate-500">{description}</p>
      {children && <div className="mt-4 flex flex-col gap-3">{children}</div>}
      {error && (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        <button type="button" className={buttonClass('ghost')} disabled={busy} onClick={onClose}>
          {cancelLabel}
        </button>
        <button type="button" className={buttonClass(danger ? 'danger' : 'primary')} disabled={busy || disabled} onClick={onConfirm}>
          {busy ? 'Đang xử lý…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}

const LEGEND: [LayoutColorKey, string][] = [
  ['Available', 'Ô đỗ'],
  ...(['EvCharging', 'road', 'entry', 'exit', 'ramp', 'pillar', 'wall'] as const).map((k): [LayoutColorKey, string] => [k, COLOR_LABELS[k]]),
];

export function Legend() {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0">
      {LEGEND.map(([key, label]) => (
        <li key={key} className="flex items-center gap-1.5 text-xs text-slate-600">
          <span className="size-3 rounded-[3px]" style={{ background: LAYOUT_COLORS[key] }} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}
