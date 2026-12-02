import React, { useMemo } from 'react';
import { tr } from '@/i18n';
import { adminCommunicationsApi } from '@/api/adminCommunicationsApi';
import type { FaqAudience, FaqItemDto } from '@/types/adminSupport';
import { ListScreen, QueryState } from '../../components/PageLayout';
import { FilterColumn, FilterPanel } from '../../components/FilterColumn';
import { CellAmount, CellStatus, CellText, DataTable } from '../../components/DataTable';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useListParams } from '../../hooks/useListParams';
import { humanizeEnum } from '../../utils/enumLabels';
import { formatNumber } from '../../utils/format';

const AUDIENCES: Array<{ value: FaqAudience; label: string }> = [
  { value: 'Driver', label: tr('Driver') },
  { value: 'LotOwner', label: tr('Lot owner') },
];

/**
 * Communications / FAQ – GET /api/v1/faqs?audience= (SupportService, chỉ bài đã công khai).
 * Audience "All" = gộp Driver + LotOwner (mỗi bài chỉ hiện một lần). Chưa có API tạo/sửa bài nên không có nút tạo.
 */
export const FaqListPage: React.FC = () => {
  const params = useListParams();
  const audienceParam = params.get('audience');
  const audience = AUDIENCES.some((a) => a.value === audienceParam) ? (audienceParam as FaqAudience) : null;

  const query = useAdminQuery(
    async () => {
      const targets: FaqAudience[] = audience ? [audience] : ['Driver', 'LotOwner'];
      const results = await Promise.all(targets.map((a) => adminCommunicationsApi.getFaqs(a)));
      const byId = new Map<number, FaqItemDto>();
      results.forEach((r) => r.categories.forEach((c) => c.items.forEach((i) => byId.set(i.id, i))));
      return [...byId.values()].sort((a, b) => a.category.localeCompare(b.category) || a.sortOrder - b.sortOrder);
    },
    [audience],
    (d) => d.length === 0
  );
  const items = useMemo(() => query.data ?? [], [query.data]);

  return (
    <ListScreen
      title={tr('FAQ')}
      subtitle={query.data ? tr('{0} published {1}', formatNumber(items.length), items.length === 1 ? tr('article') : tr('articles')) : undefined}
      filters={
        <FilterColumn>
          <FilterPanel
            title={tr('Audience')}
            value={audience ?? ''}
            onChange={(v) => params.set({ audience: v || null })}
            options={[{ value: '', label: tr('All'), count: !audience && query.data ? items.length : undefined }, ...AUDIENCES.map((a) => ({ ...a, count: audience === a.value && query.data ? items.length : undefined }))]}
          />
        </FilterColumn>
      }
    >
      <DataTable
        rows={query.status === 'ready' ? items : []}
        rowKey={(r) => r.id}
        columns={[
          { key: 'cat', header: tr('Category'), width: 120, render: (r) => <CellText>{r.category}</CellText> },
          { key: 'q', header: tr('Question'), render: (r) => <CellText>{r.question}</CellText> },
          { key: 'aud', header: tr('Audience'), width: 110, render: (r) => <CellText>{humanizeEnum(r.audience)}</CellText> },
          { key: 'order', header: tr('Order'), width: 70, render: (r) => <CellText>{r.sortOrder}</CellText> },
          { key: 'pub', header: tr('Published'), width: 110, render: () => <CellStatus value="Published" /> },
          { key: 'views', header: tr('Views'), width: 80, align: 'right', render: (r) => <CellAmount>{formatNumber(r.viewCount)}</CellAmount> },
        ]}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{ emptyTitle: tr('No FAQ articles'), emptyMessage: tr('Published articles for drivers and owners appear here.'), errorTitle: tr('Could not load FAQ articles'), service: 'SupportService' }}
          />
        }
      />
    </ListScreen>
  );
};
