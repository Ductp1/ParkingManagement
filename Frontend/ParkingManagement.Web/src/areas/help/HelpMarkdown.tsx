import React, { useState } from 'react';

/** Ảnh chụp chưa có trong public/help thì ẩn cả khung, không để ảnh vỡ. */
const STYLE = {
  portal: {
    figure: 'rounded-xl border-slate-200 bg-white',
    caption: 'text-xs text-slate-500',
    list: 'text-sm text-slate-700',
    text: 'text-sm text-slate-700',
    heading: 'text-sm font-bold text-slate-900',
  },
  /** Cổng quản trị: góc vuông, chữ và màu theo token --admin-*. */
  admin: {
    figure: 'max-w-[600px] shrink-0 border-(--admin-border-default) bg-(--admin-surface-card)',
    caption: 'adm-type-body-small border-t border-(--admin-border-default) text-(--admin-text-secondary)',
    list: 'adm-type-body-default text-(--admin-text-primary)',
    text: 'adm-type-body-default text-(--admin-text-primary)',
    heading: 'adm-type-panel-title uppercase text-(--admin-text-secondary)',
  },
};
type HelpStyle = (typeof STYLE)['portal'];

const Shot: React.FC<{ src: string; alt: string; style: HelpStyle }> = ({ src, alt, style }) => {
  const [missing, setMissing] = useState(false);
  if (missing) return null;
  return (
    <figure className={`m-0 overflow-hidden border ${style.figure}`}>
      <img src={src} alt={alt} loading="lazy" className="block w-full" onError={() => setMissing(true)} />
      <figcaption className={`px-3 py-2 ${style.caption}`}>{alt}</figcaption>
    </figure>
  );
};

const inline = (text: string) => text.split('**').map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : part));

export interface HelpSection {
  /** Mã mục ghi sau tiêu đề dạng "## Tiêu đề {mã}"; bài không cần mã thì để trống. */
  id: string;
  title: string;
  lines: string[];
}

/** Mỗi "## " là một mục. */
export const parseSections = (markdown: string): HelpSection[] =>
  markdown
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [heading, ...lines] = block.split(/\r?\n/);
      const [, title, id = ''] = /^(.*?)(?:\s*\{([^}]*)\})?\s*$/.exec(heading)!;
      return { id, title, lines: lines.map((l) => l.trim()).filter(Boolean) };
    });

/**
 * shortcut: chỉ hiểu đúng cú pháp các file trong src/help dùng ("### " tiêu đề phụ, danh sách "1." và "- ", **đậm**, ảnh,
 * đoạn văn); cần bảng / link / danh sách lồng thì chuyển sang react-markdown.
 */
export const HelpBody: React.FC<{ lines: string[]; admin?: boolean }> = ({ lines, admin = false }) => {
  const style = STYLE[admin ? 'admin' : 'portal'];
  const blocks: React.ReactNode[] = [];
  let items: string[] = [];
  let ordered = false;
  const flush = () => {
    if (items.length === 0) return;
    const List = ordered ? 'ol' : 'ul';
    blocks.push(
      <List key={blocks.length} className={`m-0 space-y-1.5 pl-5 leading-relaxed ${ordered ? 'list-decimal' : 'list-disc'} ${style.list}`}>
        {items.map((s, i) => (
          <li key={i}>{inline(s)}</li>
        ))}
      </List>
    );
    items = [];
  };
  for (const line of lines) {
    const item = /^(\d+\.|-)\s+(.*)$/.exec(line);
    if (item) {
      const isStep = item[1] !== '-';
      if (isStep !== ordered) flush();
      ordered = isStep;
      items.push(item[2]);
      continue;
    }
    flush();
    const image = /^!\[(.*)\]\((.*)\)$/.exec(line);
    blocks.push(
      image ? (
        <Shot key={image[2]} src={image[2]} alt={image[1]} style={style} />
      ) : line.startsWith('### ') ? (
        <h4 key={blocks.length} className={`m-0 mt-2 ${style.heading}`}>
          {line.slice(4)}
        </h4>
      ) : (
        <p key={blocks.length} className={`m-0 ${style.text}`}>
          {inline(line)}
        </p>
      )
    );
  }
  flush();
  return <div className="flex flex-col gap-3">{blocks}</div>;
};
