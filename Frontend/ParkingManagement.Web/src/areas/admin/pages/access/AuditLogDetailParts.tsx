import React from 'react';
import { tr } from '@/i18n';
import { Link } from 'react-router-dom';
import type { AuditFieldChangeDto, AuditLogDetailDto } from '@/types/adminAuditLogs';
import { DetailList, DetailRow } from '../../components/DetailRow';
import { formatDateTimeIct } from '../../utils/format';
import {
  auditChangeTone,
  auditEntityLink,
  auditLogListLink,
  auditUserLink,
  auditActorText,
  auditValueText,
  type AuditChangeTone,
} from './auditLogFormat';
import { actionLabel, auditObjectText, humanizeCode } from './auditLabels';
import { usePersonNames } from '../../hooks/usePersonNames';

const TONE: Record<AuditChangeTone, { label: string; dot: string; row: string }> = {
  added: {
    label: tr('Added'),
    dot: 'bg-(--admin-status-success)',
    row: 'bg-[color-mix(in_srgb,var(--admin-status-success)_6%,transparent)]',
  },
  removed: {
    label: tr('Removed'),
    dot: 'bg-(--admin-status-danger)',
    row: 'bg-[color-mix(in_srgb,var(--admin-status-danger)_6%,transparent)]',
  },
  modified: {
    label: tr('Modified'),
    dot: 'bg-(--admin-status-warning)',
    row: 'bg-[color-mix(in_srgb,var(--admin-status-warning)_6%,transparent)]',
  },
};

const InlineLink: React.FC<{ to: string | null; children: React.ReactNode }> = ({ to, children }) =>
  to ? (
    <Link to={to} className="adm-type-link-default text-(--admin-brand-navy-900) hover:underline">
      {children}
    </Link>
  ) : (
    <>{children}</>
  );

/** Bảng trường thay đổi: chấm màu + nền nhạt theo loại, giá trị cũ gạch ngang khi bị sửa / xóa. Dòng hiện so le. */
export const AuditChangesTable: React.FC<{ changes: AuditFieldChangeDto[] }> = ({ changes }) =>
  changes.length === 0 ? (
    <p className="adm-type-body-regular-12 adm-motion-fade m-0 px-3 py-4 text-(--admin-text-secondary)">
      {tr('No field changes – old and new values are the same or were not recorded.')}
    </p>
  ) : (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead>
          <tr>
            {[tr('Field'), tr('Change'), tr('Old value'), tr('New value')].map((h) => (
              <th
                key={h}
                scope="col"
                className="adm-type-table-header h-7 border-r border-(--admin-table-header-border) bg-(--admin-table-header) px-3 text-left whitespace-nowrap uppercase text-(--admin-text-on-navy) last:border-r-0"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {changes.map((c, i) => {
            const tone = auditChangeTone(c.kind);
            const t = TONE[tone];
            return (
              <tr
                key={c.field}
                className={`adm-motion-rise border-b border-(--admin-border-default) ${t.row}`}
                style={{ '--adm-delay': `calc(var(--stagger-step) * ${Math.min(i, 7)})` } as React.CSSProperties}
              >
                <td className="adm-type-body-default px-3 py-2 align-top break-all text-(--admin-text-primary)">
                  {c.field === '$' ? tr('Value') : humanizeCode(c.field)}
                </td>
                <td className="px-3 py-2 align-top whitespace-nowrap">
                  <span className="adm-type-status-label inline-flex items-center gap-1.5 text-(--admin-text-primary)">
                    <span className={`h-2 w-2 rounded-full ${t.dot}`} aria-hidden="true" />
                    {t.label}
                  </span>
                </td>
                <td className="adm-type-body-mono px-3 py-2 align-top break-all text-(--admin-text-secondary)">
                  <span className={tone === 'added' ? '' : 'line-through decoration-(--admin-status-danger)/60'}>
                    {tone === 'added' ? '—' : auditValueText(c.oldValue)}
                  </span>
                </td>
                <td className="adm-type-body-mono px-3 py-2 align-top break-all text-(--admin-text-primary)">
                  {tone === 'removed' ? '—' : auditValueText(c.newValue)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

export const AuditJsonBlock: React.FC<{ value: unknown }> = ({ value }) =>
  value === null || value === undefined ? (
    <span className="adm-type-body-regular-12 text-(--admin-text-secondary)">{tr('— not recorded')}</span>
  ) : (
    <pre className="adm-type-body-mono adm-motion-fade m-0 max-h-[360px] overflow-auto rounded-[2px] bg-(--admin-surface-page) p-3 whitespace-pre-wrap break-all text-(--admin-text-primary)">
      {JSON.stringify(value, null, 2)}
    </pre>
  );

/** Thông tin dòng audit bằng lời + link tới bản ghi và người thực hiện. */
export const AuditEntryList: React.FC<{ log: AuditLogDetailDto }> = ({ log }) => {
  const nameOf = usePersonNames(log.actorName ? [] : [log.userId]);
  const entityLink = auditEntityLink(log.entityName, log.entityId);
  return (
    <DetailList>
      <DetailRow label={tr('Time')}>{formatDateTimeIct(log.createdAtUtc)}</DetailRow>
      <DetailRow label={tr('Done by')}>
        <InlineLink to={auditUserLink(log.userId)}>{auditActorText(log, nameOf)}</InlineLink>
        {log.actorEmail ? ` · ${log.actorEmail}` : ''}
      </DetailRow>
      <DetailRow label={tr('Action')}>{actionLabel(log.action)}</DetailRow>
      <DetailRow label={tr('About')}>
        <InlineLink to={entityLink}>{auditObjectText(log.entityName, log.entityId)}</InlineLink>
      </DetailRow>
      <DetailRow label={tr('Reason')}>{log.reason ?? '—'}</DetailRow>
    </DetailList>
  );
};

/** Mã, service, JSON gốc – chỉ cần khi tra lỗi nên thu gọn. */
export const AuditTechnicalDetails: React.FC<{ log: AuditLogDetailDto }> = ({ log }) => (
  <details className="border border-(--admin-border-default) bg-(--admin-surface-card)">
    <summary className="adm-type-panel-title cursor-pointer px-3 py-2 uppercase text-(--admin-text-secondary)">{tr('Technical details')}</summary>
    <div className="flex flex-col gap-3 p-3">
      <DetailList>
        <DetailRow label={tr('Entry number')}>{log.id}</DetailRow>
        <DetailRow label={tr('Action code')}>
          <span className="adm-type-body-mono">{log.action}</span>
        </DetailRow>
        <DetailRow label={tr('Source service')}>{log.sourceService}</DetailRow>
        <DetailRow label={tr('Record')}>
          <span className="adm-type-body-mono">
            {log.entityName} {log.entityId ?? '—'}
          </span>
        </DetailRow>
        <DetailRow label={tr('User ID')}>{log.userId ?? '—'}</DetailRow>
        <DetailRow label={tr('Owner profile ID')}>{log.ownerProfileId ?? '—'}</DetailRow>
        <DetailRow label={tr('IP address')}>{log.ipAddress ?? '—'}</DetailRow>
      </DetailList>
      <div className="flex flex-col gap-1">
        <span className="adm-type-body-strong text-(--admin-text-primary)">{tr('Old values')}</span>
        <AuditJsonBlock value={log.oldValues} />
      </div>
      <div className="flex flex-col gap-1">
        <span className="adm-type-body-strong text-(--admin-text-primary)">{tr('New values')}</span>
        <AuditJsonBlock value={log.newValues} />
      </div>
    </div>
  </details>
);

/** Lối tắt sang danh sách đã lọc: cùng bản ghi / cùng người thực hiện / cùng chủ bãi. */
export const AuditRelatedLinks: React.FC<{ log: AuditLogDetailDto }> = ({ log }) => {
  const links = [
    log.entityId && { to: auditLogListLink({ entity: log.entityName, entityId: log.entityId }), label: tr('All entries about this record') },
    log.userId !== null && { to: auditLogListLink({ userId: log.userId }), label: tr('All entries by this person') },
    log.ownerProfileId !== null && { to: auditLogListLink({ ownerProfileId: log.ownerProfileId }), label: tr('All entries of this lot owner') },
  ].filter((l): l is { to: string; label: string } => Boolean(l));
  if (links.length === 0) return <span className="adm-type-body-regular-12 text-(--admin-text-secondary)">—</span>;
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0">
      {links.map((l) => (
        <li key={l.to}>
          <Link to={l.to} className="adm-type-link-default text-(--admin-brand-navy-900) hover:underline">
            {l.label} →
          </Link>
        </li>
      ))}
    </ul>
  );
};
