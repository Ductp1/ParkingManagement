import React from 'react';
import { tr } from '@/i18n';
import { AdminIcon } from './AdminIcon';
import { scaleIcon } from './adminIcons';
import { AdminButton } from './AdminButton';

export type StateBlockType =
  | 'empty'
  | 'error'
  | 'noPermission'
  | 'loading'
  | 'unavailable'
  | 'notFound'
  | 'offline'
  | 'sessionExpired'
  | 'comingSoon';

interface StateBlockProps {
  type: StateBlockType;
  title?: string;
  message?: string;
  onRetry?: () => void;
  /** Nhãn nút thử lại (mặc định "Retry"; màn tiếng Việt truyền "Thử lại"). */
  retryLabel?: string;
  /** Bỏ viền khi nằm trong panel/bảng đã có viền. */
  bare?: boolean;
  className?: string;
  /** Nút/link phụ dưới thông điệp (vd. "Back to Finance" ở màn comingSoon). */
  action?: React.ReactNode;
}

const DEFAULT_COPY: Record<Exclude<StateBlockType, 'loading'>, { title: string; message: string }> = {
  empty: { title: tr('Nothing here yet'), message: tr('No records match the current filters.') },
  error: { title: tr('Something went wrong'), message: tr('The server did not respond. Try again.') },
  noPermission: {
    title: tr('You do not have access'),
    message: tr('This area is for administrators. Ask an administrator to grant you access.'),
  },
  unavailable: {
    title: tr('This isn\'t available yet'),
    message: tr('It will appear here as soon as it is ready.'),
  },
  notFound: { title: tr('Not found'), message: tr('This record does not exist or has been removed.') },
  offline: { title: tr('You are offline'), message: tr('Check your internet connection, then try again.') },
  sessionExpired: { title: tr('Your session has ended'), message: tr('Taking you to the sign-in page…') },
  comingSoon: { title: tr('This page isn\'t available yet'), message: tr('It will appear here as soon as it is ready.') },
};

const ICON: Record<Exclude<StateBlockType, 'loading'>, Parameters<typeof scaleIcon>[0]> = {
  empty: 'inbox',
  unavailable: 'inbox',
  error: 'alert',
  offline: 'alert',
  noPermission: 'ban',
  notFound: 'search',
  sessionExpired: 'lock',
  comingSoon: 'clock',
};

/** Trạng thái có nút thử lại khi màn truyền onRetry. */
const RETRYABLE = new Set<StateBlockType>(['error', 'offline']);

/** Shell/State block: Empty / Error + Retry / Offline + Retry / Not found / No permission / Session ended / Loading skeleton. */
export const StateBlock: React.FC<StateBlockProps> = ({ type, title, message, onRetry, retryLabel = tr('Retry'), bare, className, action }) => {
  const frame = `${bare ? '' : 'border border-(--admin-border-default)'} bg-(--admin-surface-card) ${className ?? ''}`;

  if (type === 'loading') {
    return (
      <div className={`flex flex-col gap-3 p-4 ${frame}`} aria-busy="true" aria-label={tr('Loading')}>
        {['100%', '76%', '100%', '88%', '65%', '100%'].map((w, i) => (
          <span key={i} className="adm-skeleton block h-3.5 rounded-[2px]" style={{ width: w }} />
        ))}
      </div>
    );
  }

  const copy = DEFAULT_COPY[type];
  const icon = ICON[type];
  const assertive = type === 'error' || type === 'offline' || type === 'sessionExpired';
  return (
    <div
      role={assertive ? 'alert' : 'status'}
      className={`adm-motion-fade flex min-h-[220px] flex-col items-center justify-center gap-2 px-6 py-8 text-center ${frame}`}
    >
      <span className="text-(--admin-text-secondary)" aria-hidden="true">
        <AdminIcon icon={scaleIcon(icon, 32)} />
      </span>
      <p className="adm-type-body-strong-13 m-0 text-(--admin-text-primary)">{title ?? copy.title}</p>
      <p className="adm-type-body-regular-12 m-0 max-w-[560px] text-(--admin-text-secondary)">{message ?? copy.message}</p>
      {RETRYABLE.has(type) && onRetry && (
        <AdminButton variant="secondary" icon="refresh" onClick={onRetry} className="mt-1">
          {retryLabel}
        </AdminButton>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
};
