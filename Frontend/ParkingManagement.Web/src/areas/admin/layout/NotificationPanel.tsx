import React, { useState } from 'react';
import { tr } from '@/i18n';
import { useNavigate } from 'react-router-dom';
import type { NotificationDto, NotificationInboxDto } from '@/types/notification';
import type { AdminQueryResult } from '../hooks/useAdminQuery';
import { QueryState } from '../components/PageLayout';
import { formatShortDateTime } from '../utils/format';
import { NOTIFICATION_TABS, adminPathOf, categoryOf, groupNotifications, type NotificationGroup } from './notificationGroups';

interface NotificationPanelProps {
  inbox: AdminQueryResult<NotificationInboxDto>;
  onRead: (n: NotificationDto) => void;
  onReadAll: () => void;
  onClose: () => void;
}

/** Shell/Notification panel (Figma 142:334): dropdown 360 dưới chuông – InApp Notifications của admin. */
export const NotificationPanel: React.FC<NotificationPanelProps> = ({ inbox, onRead, onReadAll, onClose }) => {
  const navigate = useNavigate();
  // Mở một nhóm = đánh dấu đã đọc mọi thông báo chưa đọc của hồ sơ đó rồi mở màn của thông báo mới nhất.
  const open = (g: NotificationGroup) => {
    g.unread.forEach(onRead);
    const path = adminPathOf(g.latest);
    if (!path) return;
    onClose();
    navigate(path);
  };
  const items = inbox.data?.items.items ?? [];
  // Lọc trước khi gộp: một hồ sơ có cả thông báo KYB lẫn hợp đồng hiện ở đúng tab của từng loại.
  const [tab, setTab] = useState<(typeof NOTIFICATION_TABS)[number]>('All');
  const shown = tab === 'All' ? items : items.filter((n) => categoryOf(n.templateKey) === tab);
  const groups = groupNotifications(shown);
  return (
    <div className="adm-dropdown absolute top-10 right-0 z-40 flex w-[360px] flex-col rounded-[4px] border border-(--admin-border-default) bg-(--admin-surface-card) shadow-[0_4px_12px_rgb(0_0_0/0.12)]">
      <div className="flex h-10 items-center justify-between border-b border-(--admin-border-default) px-3">
        <span className="adm-type-panel-title uppercase text-(--admin-text-secondary)">{tr('Notifications')}</span>
        {(inbox.data?.unreadCount ?? 0) > 0 && (
          <button type="button" onClick={onReadAll} className="adm-type-link-small text-(--admin-brand-navy-900) hover:underline">
            {tr('Mark all as read')}
          </button>
        )}
      </div>
      <div role="group" aria-label={tr('Notification categories')} className="flex flex-wrap gap-1 border-b border-(--admin-border-default) px-3 py-1.5">
        {NOTIFICATION_TABS.map((t) => {
          const unread = items.filter((n) => !n.isRead && (t === 'All' || categoryOf(n.templateKey) === t)).length;
          return (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => setTab(t)}
              className={`adm-type-body-small rounded-[4px] px-2 py-0.5 ${tab === t ? 'bg-(--admin-surface-selected) text-(--admin-text-primary)' : 'text-(--admin-text-secondary)'}`}
            >
              {tr(t)}
              {unread > 0 && ` (${unread})`}
            </button>
          );
        })}
      </div>
      <div className="max-h-[360px] overflow-y-auto">
        {inbox.status === 'ready' && shown.length > 0 ? (
          groups.map((g) => {
            const n = g.latest;
            const unread = g.unread.length > 0;
            return (
              <button
                key={g.key}
                type="button"
                onClick={() => open(g)}
                className={`flex w-full gap-2.5 border-b border-(--admin-border-default) px-3 py-2.5 text-left last:border-b-0 ${unread ? 'bg-(--admin-surface-selected)' : ''}`}
              >
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${unread ? 'bg-(--admin-brand-navy-900)' : 'bg-(--admin-border-default)'}`} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="adm-type-body-small text-(--admin-text-placeholder)">
                    {g.category}
                    {g.items.length > 1 && tr(' · {0} updates{1}', g.items.length, g.unread.length > 0 ? tr(', {0} unread', g.unread.length) : '')}
                  </span>
                  <span className="adm-type-body-strong text-(--admin-text-primary)">{n.title}</span>
                  <span className="adm-type-body-regular-12 text-(--admin-text-secondary)">{n.body}</span>
                  {g.items.length > 1 && (
                    <span className="adm-type-body-small truncate text-(--admin-text-placeholder)">
                      {tr('Earlier:')}{' '}{g.items.slice(1, 4).map((i) => i.title).join(' · ')}
                      {g.items.length > 4 ? ' …' : ''}
                    </span>
                  )}
                  <span className="adm-type-body-small text-(--admin-text-placeholder)">{formatShortDateTime(n.createdAtUtc)}</span>
                </span>
              </button>
            );
          })
        ) : (
          <QueryState
            status={inbox.status === 'ready' ? 'empty' : inbox.status}
            error={inbox.error}
            onRetry={inbox.refetch}
            copy={{ emptyTitle: tr('No notifications'), emptyMessage: tr('New admin notifications appear here.'), errorTitle: tr('Could not load notifications'), service: 'NotificationService' }}
          />
        )}
      </div>
    </div>
  );
};
