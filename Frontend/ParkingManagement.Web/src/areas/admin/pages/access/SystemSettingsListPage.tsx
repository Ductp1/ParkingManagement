import React, { useMemo } from 'react';
import { tr } from '@/i18n';
import { useNavigate } from 'react-router-dom';
import { adminSettingsApi } from '@/api/adminSettingsApi';
import { SystemConfigChangeStatus } from '@/types/adminEnums';
import type { SystemConfigChangeDto, SystemConfigDto } from '@/types/adminSettings';
import { ListScreen, QueryState } from '../../components/PageLayout';
import { CellMuted, CellText, CellView, DataTable, type DataTableColumn } from '../../components/DataTable';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { formatDate } from '../../utils/format';
import { SETTING_CATALOG } from './settingsCatalog';

const BASE = '/admin/access/system-settings';

/** Thay đổi sắp tới của mỗi key: lấy trang 1 history, chọn bản Scheduled sớm nhất. */
const useNextChanges = (keys: string[]) =>
  useAdminQuery(
    keys.length === 0
      ? null
      : async () => {
          const results = await Promise.allSettled(keys.map((k) => adminSettingsApi.getHistory(k, 1, 20)));
          const map: Record<string, SystemConfigChangeDto | null> = {};
          results.forEach((r, i) => {
            map[keys[i]] =
              r.status === 'fulfilled'
                ? r.value.items
                    .filter((c) => c.status === SystemConfigChangeStatus.Scheduled)
                    .sort((a, b) => a.effectiveFromUtc.localeCompare(b.effectiveFromUtc))[0] ?? null
                : null;
          });
          return map;
        },
    [keys.join('|')]
  );

/** Access & Configuration / System Settings / List (US-098) – chỉ những tham số đang có tác dụng (SETTING_CATALOG). */
export const SystemSettingsListPage: React.FC = () => {
  const navigate = useNavigate();
  const query = useAdminQuery(() => adminSettingsApi.getAll(), [], (d) => !d.configs.some((c) => c.key in SETTING_CATALOG));
  const configs = useMemo(() => (query.data?.configs ?? []).filter((c) => c.key in SETTING_CATALOG), [query.data]);
  const next = useNextChanges(useMemo(() => configs.map((c) => c.key), [configs]));

  const columns: DataTableColumn<SystemConfigDto>[] = [
    { key: 'name', header: tr('Setting'), width: 280, render: (r) => <CellText>{SETTING_CATALOG[r.key].name}</CellText> },
    { key: 'value', header: tr('Current value'), width: 160, render: (r) => <CellText>{SETTING_CATALOG[r.key].format(r.value)}</CellText> },
    { key: 'desc', header: tr('Description'), render: (r) => <CellMuted>{SETTING_CATALOG[r.key].description}</CellMuted> },
    {
      key: 'next',
      header: tr('Next change'),
      width: 190,
      render: (r) => {
        const change = next.data?.[r.key];
        return (
          <CellText>
            {next.status === 'loading' ? '…' : change ? tr('{0} from {1}', SETTING_CATALOG[r.key].format(change.value), formatDate(change.effectiveFromUtc)) : '—'}
          </CellText>
        );
      },
    },
    { key: 'actions', header: '', width: 74, render: (r) => <CellView to={`${BASE}/${encodeURIComponent(r.key)}`} /> },
  ];

  return (
    <ListScreen title={tr('System Settings')} subtitle={query.data ? tr('Values in effect now') : '—'}>
      <DataTable
        columns={columns}
        rows={query.status === 'ready' ? configs : []}
        rowKey={(r) => r.key}
        onRowClick={(r) => navigate(`${BASE}/${encodeURIComponent(r.key)}`)}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{ emptyTitle: tr('No settings'), emptyMessage: tr('There is nothing to configure.'), errorTitle: tr('Could not load settings'), service: 'AdminService' }}
          />
        }
      />
    </ListScreen>
  );
};
