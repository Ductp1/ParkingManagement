import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminSettingsApi } from '@/api/adminSettingsApi';
import type { FeatureFlagDto } from '@/types/adminSettings';
import { ListScreen, QueryState } from '../../components/PageLayout';
import { CellMuted, CellText, DataTable } from '../../components/DataTable';
import { TextAreaField, ToggleField } from '../../components/FormFields';
import { AdminDialog } from '../../components/AdminDialog';
import { DetailRow } from '../../components/DetailRow';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useAdminToast } from '../../hooks/useAdminToast';
import { formatDateTimeIct, formatNumber } from '../../utils/format';
import { usePersonNames } from '../../hooks/usePersonNames';
import { FEATURE_CATALOG } from './settingsCatalog';

const featureName = (key: string) => FEATURE_CATALOG[key]?.name ?? key;

/** Dialog xác nhận bật/tắt: bắt buộc nhập lý do (ghi vào AuditLogs); lỗi API (409 khi Admin khác vừa đổi) hiện ngay trong dialog. */
const ToggleFlagDialog: React.FC<{
  flag: FeatureFlagDto;
  onClose: () => void;
  onDone: (flag: FeatureFlagDto) => void;
  onFailed: () => void;
}> = ({ flag, onClose, onDone, onFailed }) => {
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const reasonError = reason.trim() === '' ? tr('A reason is required.') : null;

  const confirm = async () => {
    setSubmitted(true);
    if (reasonError) return;
    setSubmitting(true);
    setApiError(null);
    try {
      onDone(await adminSettingsApi.updateFeatureFlag(flag.key, { isEnabled: !flag.isEnabled, reason: reason.trim() }));
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
      setSubmitting(false);
      onFailed();   // 409: Admin khác vừa đổi flag → tải lại để danh sách phía sau hiện đúng giá trị
    }
  };

  return (
    <AdminDialog
      open
      title={`${flag.isEnabled ? tr('Disable') : tr('Enable')} ${featureName(flag.key)}?`}
      description={tr('Screens pick up the change within 5 minutes. Recorded in the audit log.')}
      onClose={onClose}
      onConfirm={confirm}
      confirmLabel={flag.isEnabled ? tr('Turn off') : tr('Turn on')}
      destructive={flag.isEnabled}
      submitting={submitting}
      error={apiError}
    >
      <div className="rounded-[2px] border border-(--admin-border-default)">
        <DetailRow label={tr('Feature')}>{featureName(flag.key)}</DetailRow>
        <DetailRow label={tr('Current')}>{flag.isEnabled ? tr('On') : tr('Off')}</DetailRow>
        <DetailRow label={tr('New')}>{flag.isEnabled ? tr('Off') : tr('On')}</DetailRow>
      </div>
      <TextAreaField label={tr('Reason')} required value={reason} onChange={setReason} maxLength={1000} error={submitted ? reasonError : null} />
    </AdminDialog>
  );
};

/** Access & Configuration / Feature Flags (US-099) – đọc từ GET /api/v1/admin/settings, bật/tắt qua PUT .../feature-flags/{key}. */
export const FeatureFlagsPage: React.FC = () => {
  const toast = useAdminToast();
  const query = useAdminQuery(() => adminSettingsApi.getAll(), [], (d) => !d.featureFlags.some((f) => f.key in FEATURE_CATALOG));
  const [target, setTarget] = useState<FeatureFlagDto | null>(null);
  const flags = (query.data?.featureFlags ?? []).filter((f) => f.key in FEATURE_CATALOG);
  const personName = usePersonNames(flags.map((f) => f.updatedByUserId));

  return (
    <ListScreen title={tr('Features')} subtitle={query.data ? tr('{0} {1} you can turn on or off', formatNumber(flags.length), flags.length === 1 ? tr('feature') : tr('features')) : undefined}>
      <DataTable
        rows={query.status === 'ready' ? flags : []}
        rowKey={(r) => r.key}
        columns={[
          { key: 'name', header: tr('Feature'), width: 280, render: (r) => <CellText>{featureName(r.key)}</CellText> },
          { key: 'desc', header: tr('Description'), render: (r) => <CellMuted>{FEATURE_CATALOG[r.key]?.description ?? '—'}</CellMuted> },
          {
            key: 'enabled',
            header: tr('Enabled'),
            width: 120,
            render: (r) => <ToggleField label={r.isEnabled ? tr('On') : tr('Off')} checked={r.isEnabled} onChange={() => setTarget(r)} />,
          },
          {
            key: 'by',
            header: tr('Updated by'),
            width: 170,
            render: (r) =>
              r.updatedByUserId != null ? (
                <CellMuted>
                  {personName(r.updatedByUserId)}
                  <br />
                  {formatDateTimeIct(r.updatedAtUtc)}
                </CellMuted>
              ) : (
                <CellMuted>—</CellMuted>
              ),
          },
        ]}
        placeholder={
          <QueryState
            status={query.status}
            error={query.error}
            onRetry={query.refetch}
            copy={{ emptyTitle: tr('No features'), emptyMessage: tr('There is nothing to turn on or off.'), errorTitle: tr('Could not load features'), service: 'AdminService' }}
          />
        }
      />
      {target && (
        <ToggleFlagDialog
          key={target.key}
          flag={target}
          onClose={() => setTarget(null)}
          onFailed={query.refetch}
          onDone={(flag) => {
            setTarget(null);
            toast.show({ type: 'success', title: tr('Feature updated'), message: tr('{0} is now {1}.', featureName(flag.key), flag.isEnabled ? tr('On') : tr('Off')) });
            query.refetch();
          }}
        />
      )}
    </ListScreen>
  );
};
