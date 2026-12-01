import React from 'react';
import { HelpBody } from '@/areas/help/HelpMarkdown';
import { helpSections } from '@/areas/help/helpContent';
import { lang, tr } from '@/i18n';
import { AdminDrawer } from '../components/AdminDrawer';
import { FilterPanel } from '../components/FilterColumn';
import { ADMIN_SECTIONS } from '../navigation';

/** Mục tổng quan quy trình; các mục còn lại có id "{section}/{tab}" trùng menu. */
export const GUIDE_START = 'start';

/** Hướng dẫn mở từ nút "?" góc trên bên phải: chọn mục bên trái, nội dung bên phải; ngôn ngữ theo nút EN/VI. */
export const GuideDrawer: React.FC<{ topic: string; onSelect: (topic: string) => void; onClose: () => void }> = ({ topic, onSelect, onClose }) => {
  const topics = helpSections(lang, 'Admin');
  // Tab chưa có bài (vd. trang chi tiết lạ) thì mở phần tổng quan.
  const current = topics.find((t) => t.id === topic) ?? topics[0];
  const groups = [
    { title: tr('Getting started'), items: topics.filter((t) => t.id === GUIDE_START) },
    ...ADMIN_SECTIONS.map((s) => ({ title: s.label, items: topics.filter((t) => t.id.startsWith(`${s.key}/`)) })),
  ].filter((g) => g.items.length > 0);

  return (
    <AdminDrawer open width={1040} title={tr('User guide')} description={tr('How to use each admin screen')} onClose={onClose}>
      <div className="flex items-start gap-4">
        <nav aria-label={tr('Topics')} className="flex w-[230px] shrink-0 flex-col gap-2">
          {groups.map((g) => (
            <FilterPanel key={g.title} title={g.title} value={current.id} onChange={onSelect} options={g.items.map((t) => ({ value: t.id, label: t.title }))} />
          ))}
        </nav>
        {/* Cột nội dung dính đầu ngăn và tự cuộn, để danh sách mục dài không kéo bài đang đọc đi; key: đổi mục thì đọc từ đầu. */}
        <article key={current.id} className="adm-motion-fade sticky top-0 flex max-h-[calc(100vh-110px)] min-w-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
          <h3 className="adm-type-heading-dialog m-0 text-(--admin-text-primary)">{current.title}</h3>
          <HelpBody lines={current.lines} admin />
        </article>
      </div>
    </AdminDrawer>
  );
};
