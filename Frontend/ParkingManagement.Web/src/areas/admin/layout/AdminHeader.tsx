import React, { useEffect, useRef, useState } from 'react';
import { lang, setLang, tr } from '@/i18n';
import { Link, useSearchParams } from 'react-router-dom';
import { visibleTabs, type AdminSection, type AdminTab } from '../navigation';
import type { NotificationDto, NotificationInboxDto } from '@/types/notification';
import type { AdminQueryResult } from '../hooks/useAdminQuery';
import { AdminIcon } from '../components/AdminIcon';
import { NotificationPanel } from './NotificationPanel';
import { GUIDE_START, GuideDrawer } from './GuideDrawer';
import { ProfileMenu } from './ProfileMenu';
import iconBell from '../assets/icons/icon-bell.svg';
import avatarUser from '../assets/icons/avatar-user.svg';

interface AdminHeaderProps {
  section: AdminSection;
  activeTab: AdminTab | null;
  /** Nhãn màn chi tiết (breadcrumb cấp 3), ví dụ mã hồ sơ KYB. */
  detailLabel: string | null;
  inbox: AdminQueryResult<NotificationInboxDto>;
  onReadNotification: (n: NotificationDto) => void;
  onReadAll: () => void;
  profile: { name: string; email: string | null; roles: string; profilePath: string | null };
  onSignOut: () => void;
}

/** Shell/Header (Figma 113:624): hàng breadcrumb 52px + tab bar 40px; mọi section đều hiện tab bar. */
export const AdminHeader: React.FC<AdminHeaderProps> = ({ section, activeTab, detailLabel, inbox, onReadNotification, onReadAll, profile, onSignOut }) => {
  const [open, setOpen] = useState<'bell' | 'profile' | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const unreadCount = inbox.data?.unreadCount ?? 0;
  const separator = <span className="text-(--admin-border-default)">/</span>;
  // Bài hướng dẫn đang mở nằm trên URL (?guide=…): tải lại vẫn giữ, chuyển tab thì tự đóng.
  const [search, setSearch] = useSearchParams();
  const guide = search.get('guide');
  const setGuide = (topic: string | null) => {
    const next = new URLSearchParams(search);
    if (topic) next.set('guide', topic);
    else next.delete('guide');
    setSearch(next, { replace: true });
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (actionsRef.current && !actionsRef.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <header className="flex shrink-0 flex-col bg-(--admin-surface-card)">
      <div className="flex h-[52px] items-center justify-between border-b border-(--admin-border-default) px-4">
        <nav aria-label={tr('Breadcrumb')} className="adm-type-breadcrumb-default flex items-center gap-1.5 whitespace-nowrap text-(--admin-text-nav)">
          <span>{section.label}</span>
          {separator}
          {activeTab && detailLabel ? (
            <>
              {/* Danh sách chưa có nguồn (vd. Bookings) thì breadcrumb chỉ là chữ, không link tới màn trống. */}
              {activeTab.available ? (
                <Link to={activeTab.path} className="hover:underline">
                  {activeTab.label}
                </Link>
              ) : (
                <span>{activeTab.label}</span>
              )}
              {separator}
              <span key={detailLabel} className="adm-type-breadcrumb-current adm-motion-fade" aria-current="page">
                {detailLabel}
              </span>
            </>
          ) : (
            <span key={activeTab?.key ?? section.key} className="adm-type-breadcrumb-current adm-motion-fade" aria-current="page">
              {activeTab?.label ?? section.label}
            </span>
          )}
        </nav>

        <div ref={actionsRef} className="relative flex items-center gap-2">
          <button
            type="button"
            aria-label={tr('User guide')}
            title={tr('User guide')}
            onClick={() => setGuide(activeTab ? `${section.key}/${activeTab.key}` : GUIDE_START)}
            className="adm-press adm-type-body-strong flex size-8 items-center justify-center rounded-[2px] border border-(--admin-border-default) text-(--admin-text-nav) hover:bg-(--admin-surface-selected)"
          >
            ?
          </button>
          <button
            type="button"
            aria-label={lang === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt'}
            onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
            className="adm-press adm-type-body-small flex h-8 items-center gap-1 rounded-[2px] border border-(--admin-border-default) px-2 text-(--admin-text-secondary) hover:bg-(--admin-surface-selected)"
          >
            {(['en', 'vi'] as const).map((code) => (
              <span key={code} className={code === lang ? 'font-bold text-(--admin-brand-navy-900)' : undefined}>
                {code.toUpperCase()}
              </span>
            ))}
          </button>
          <button
            type="button"
            aria-label={unreadCount > 0 ? tr('Notifications, {0} unread', unreadCount) : tr('Notifications')}
            aria-expanded={open === 'bell'}
            onClick={() => setOpen((o) => (o === 'bell' ? null : 'bell'))}
            className="adm-press relative flex size-8 items-center justify-center rounded-[2px] border border-(--admin-border-default) text-(--admin-text-nav) hover:bg-(--admin-surface-selected)"
          >
            <AdminIcon icon={{ src: iconBell, width: 16, height: 16 }} />
            {/* key theo số chưa đọc: có thông báo mới thì huy hiệu pop lại một lần */}
            {unreadCount > 0 && (
              <span
                key={unreadCount}
                aria-hidden="true"
                className="adm-motion-pop absolute -top-[6px] -right-[6px] flex h-4 min-w-4 items-center justify-center rounded-full bg-(--admin-status-danger) px-1 text-[10px] leading-none font-bold text-white"
              >
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label={tr('Profile menu')}
            aria-expanded={open === 'profile'}
            onClick={() => setOpen((o) => (o === 'profile' ? null : 'profile'))}
            className="adm-press flex size-8 items-center justify-center rounded-full bg-(--admin-brand-navy-900) text-(--admin-text-on-navy)"
          >
            <AdminIcon icon={{ src: avatarUser, width: 12, height: 12 }} />
          </button>
          {open === 'bell' && (
            <NotificationPanel inbox={inbox} onRead={onReadNotification} onReadAll={onReadAll} onClose={() => setOpen(null)} />
          )}
          {open === 'profile' && (
            <ProfileMenu
              {...profile}
              onClose={() => setOpen(null)}
              onSignOut={() => {
                setOpen(null);
                onSignOut();
              }}
            />
          )}
        </div>
      </div>

      <nav aria-label={tr('{0} tabs', section.label)} className="flex h-10 items-start gap-4 overflow-x-auto border-b border-(--admin-border-default) px-4">
        {visibleTabs(section).map((tab) => {
          const isActive = tab.key === activeTab?.key;
          return (
            <Link
              key={tab.key}
              to={tab.path}
              aria-current={isActive ? 'page' : undefined}
              className={`adm-tab adm-tr-colors flex h-[39px] shrink-0 items-center whitespace-nowrap ${
                isActive ? 'adm-type-tab-active text-(--admin-brand-navy-900)' : 'adm-type-tab-default text-(--admin-text-nav) hover:text-(--admin-brand-navy-900)'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      {guide !== null && <GuideDrawer topic={guide} onSelect={setGuide} onClose={() => setGuide(null)} />}
    </header>
  );
};
