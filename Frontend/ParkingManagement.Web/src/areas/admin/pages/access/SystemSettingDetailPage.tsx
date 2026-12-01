import React, { useState } from 'react';
import { tr } from '@/i18n';
import { useParams } from 'react-router-dom';
import { adminSettingsApi } from '@/api/adminSettingsApi';
import { SystemConfigChangeStatus } from '@/types/adminEnums';
import type { SystemConfigChangeDto, SystemConfigDetailDto } from '@/types/adminSettings';
import { AdminTitleBar } from '../../layout/AdminTitleBar';
import { AdminButton } from '../../components/AdminButton';
import { AuditTrailLink } from '../../components/AuditTrailLink';
import { auditLogListLink } from './auditLogFormat';
import { Banner } from '../../components/Banner';
import { DetailColumns, QueryState } from '../../components/PageLayout';
import { Panel } from '../../components/Panel';
import { DetailList, DetailRow } from '../../components/DetailRow';
import { AdminDialog } from '../../components/AdminDialog';
import { ActionDialog } from '../../components/ActionDialog';
import { DateTimeField, SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { CellMuted, CellStatus, CellText, DataTable } from '../../components/DataTable';
import { Pagination } from '../../components/Pagination';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useAdminBreadcrumb } from '../../hooks/useAdminBreadcrumb';
import { useAdminToast } from '../../hooks/useAdminToast';
import { formatDate, formatDateTime, formatDateTimeIct, localInputToUtcIso } from '../../utils/format';
import { usePersonNames } from '../../hooks/usePersonNames';
import { SETTING_CATALOG } from './settingsCatalog';

const settingName = (key: string) => SETTING_CATALOG[key]?.name ?? key;
const display = (key: string, value: string) => SETTING_CATALOG[key]?.format(value) ?? value;

const allowedText = (c: SystemConfigDetailDto) =>
  c.allowedValues && c.allowedValues.length > 0
    ? c.allowedValues.map((v) => display(c.key, v)).join(' / ')
    : c.minValue !== null || c.maxValue !== null
      ? `${c.minValue ?? '−∞'} – ${c.maxValue ?? '∞'}`
      : '—';

/** Kiểm tra giá trị mới theo DataType/Min/Max/AllowedValues (Figma "Value must be between 1 and 120."). */
const validateValue = (c: SystemConfigDetailDto, raw: string): string | null => {
  const v = raw.trim();
  if (v === '') return tr('A value is required.');
  if (c.allowedValues && c.allowedValues.length > 0) return c.allowedValues.includes(v) ? null : tr('Value must be one of {0}.', c.allowedValues.join(', '));
  const numeric = ['int', 'decimal', 'number', 'double'].includes(c.dataType.toLowerCase());
  if (numeric) {
    const n = Number(v);
    if (Number.isNaN(n) || (c.dataType.toLowerCase() === 'int' && !Number.isInteger(n))) return tr('Value must be a valid number.');
    const min = c.minValue !== null ? Number(c.minValue) : null;
    const max = c.maxValue !== null ? Number(c.maxValue) : null;
    if ((min !== null && n < min) || (max !== null && n > max)) return tr('Value must be between {0} and {1}.', c.minValue ?? '−∞', c.maxValue ?? '∞');
  }
  if (v === c.value) return tr('The new value equals the value in effect.');
  return null;
};

const ChangeValueDialog: React.FC<{ open: boolean; config: SystemConfigDetailDto; onClose: () => void; onDone: (change: SystemConfigChangeDto) => void }> = ({
  open,
  config,
  onClose,
  onDone,
}) => {
  const [value, setValue] = useState('');
  const [effective, setEffective] = useState('');
  const [reason, setReason] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const valueError = validateValue(config, value);
  const reasonError = reason.trim() === '' ? tr('A reason is required.') : null;

  const close = () => {
    setValue('');
    setEffective('');
    setReason('');
    setSubmitted(false);
    setDateError(null);
    setApiError(null);
    onClose();
  };

  const confirm = async () => {
    setSubmitted(true);
    const iso = localInputToUtcIso(effective);
    let dErr: string | null = null;
    if (iso) {
      const t = new Date(iso).getTime();
      if (t < Date.now()) dErr = tr('Effective date cannot be in the past.');
      else if (t > Date.now() + 365 * 24 * 3600 * 1000) dErr = tr('Effective date must be within 365 days.');
    }
    setDateError(dErr);
    if (valueError || reasonError || dErr) return;
    setSubmitting(true);
    setApiError(null);
    try {
      const change = await adminSettingsApi.update(config.key, { value: value.trim(), reason: reason.trim(), effectiveFromUtc: iso });
      onDone(change);
      close();
    } catch (err: unknown) {
      setApiError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminDialog
      open={open}
      title={tr('Change value')}
      description={tr('The change is added to the history; the default value is never overwritten.')}
      onClose={close}
      onConfirm={confirm}
      confirmLabel={tr('Schedule change')}
      submitting={submitting}
      error={apiError}
    >
      <div className="rounded-[2px] border border-(--admin-border-default)">
        <DetailRow label={tr('Setting')}>{settingName(config.key)}</DetailRow>
        <DetailRow label={tr('Value in effect')}>{display(config.key, config.value)}</DetailRow>
        <DetailRow label={tr('Allowed')}>{allowedText(config)}</DetailRow>
      </div>
      {config.allowedValues && config.allowedValues.length > 0 ? (
        <SelectField
          label={tr('New value')}
          required
          value={value}
          onChange={setValue}
          options={config.allowedValues.map((v) => ({ value: v, label: display(config.key, v) }))}
          error={submitted ? valueError : null}
        />
      ) : (
        <TextField
          label={tr('New value')}
          required
          value={value}
          onChange={setValue}
          helper={SETTING_CATALOG[config.key]?.hint}
          error={submitted ? valueError : null}
        />
      )}
      <DateTimeField
        label={tr('Effective from')}
        value={effective}
        onChange={(v) => {
          setEffective(v);
          setDateError(null);
        }}
        helper={tr('Empty = immediately · not in the past · ≤ 365 days ahead')}
        error={dateError}
      />
      <TextAreaField label={tr('Reason')} required value={reason} onChange={setReason} maxLength={1000} error={submitted ? reasonError : null} />
    </AdminDialog>
  );
};

/** Access & Configuration / System Settings / Detail (US-098): tham số + lịch sử thay đổi + đổi/hủy giá trị. */
export const SystemSettingDetailPage: React.FC = () => {
  const { key = '' } = useParams();
  const toast = useAdminToast();
  const [historyPage, setHistoryPage] = useState(1);
  const [changeOpen, setChangeOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<SystemConfigChangeDto | null>(null);
  /** Dòng lịch sử vừa tạo / vừa hủy: nháy highlight một lần sau khi bảng tải lại. */
  const [highlightId, setHighlightId] = useState<number | null>(null);

  const query = useAdminQuery(key ? () => adminSettingsApi.getByKey(key) : null, [key]);
  const history = useAdminQuery(key ? () => adminSettingsApi.getHistory(key, historyPage, 20) : null, [key, historyPage], (d) => d.items.length === 0);
  useAdminBreadcrumb(key ? settingName(key) : null);
  const personName = usePersonNames(history.data?.items.map((c) => c.createdByUserId) ?? []);

  const config = query.data;
  if (!config) {
    return (
      <>
        <AdminTitleBar title={key ? settingName(key) : tr('System Settings')} />
        <QueryState
          status={query.status}
          error={query.error}
          onRetry={query.refetch}
          bare={false}
          copy={{ emptyTitle: tr('Setting not found'), emptyMessage: tr('Go back to the list.'), errorTitle: tr('Could not load the setting'), service: 'AdminService' }}
        />
      </>
    );
  }

  const scheduled = history.data?.items.filter((c) => c.status === SystemConfigChangeStatus.Scheduled) ?? [];
  const nextChange = scheduled.sort((a, b) => a.effectiveFromUtc.localeCompare(b.effectiveFromUtc))[0];
  const refresh = () => {
    query.refetch();
    history.refetch();
  };

  return (
    <>
      <AdminTitleBar
        title={settingName(config.key)}
        subtitle={tr('In effect: {0}{1}', display(config.key, config.value), nextChange ? tr(' · next: {0} from {1}', display(config.key, nextChange.value), formatDate(nextChange.effectiveFromUtc)) : '')}
        actions={
          <>
            <AuditTrailLink to={auditLogListLink({ entity: 'SystemConfig', entityId: config.key })} />
            <AdminButton onClick={() => setChangeOpen(true)}>{tr('Change value')}</AdminButton>
          </>
        }
      />
      <DetailColumns
        main={
          <Panel title={tr('Change history')} description={tr('Scheduled, in effect, superseded and cancelled changes')} padded={false}>
            <DataTable
              bare
              rows={history.status === 'ready' ? history.data?.items ?? [] : []}
              rowKey={(r) => r.id}
              highlightKey={highlightId}
              columns={[
                { key: 'value', header: tr('Value'), render: (r) => <CellText>{display(config.key, r.value)}</CellText> },
                { key: 'prev', header: tr('Previous'), render: (r) => <CellText>{display(config.key, r.previousValue)}</CellText> },
                { key: 'from', header: tr('Effective from'), render: (r) => <CellMuted>{formatDateTime(r.effectiveFromUtc)}</CellMuted> },
                { key: 'status', header: tr('Status'), render: (r) => <CellStatus value={r.status} /> },
                { key: 'reason', header: tr('Reason'), render: (r) => <CellText>{r.cancelReason ?? r.reason}</CellText> },
                { key: 'by', header: tr('By'), render: (r) => <CellText>{personName(r.createdByUserId)}</CellText> },
                {
                  key: 'actions',
                  header: '',
                  width: 80,
                  render: (r) =>
                    r.status === SystemConfigChangeStatus.Scheduled && (
                      <AdminButton variant="ghost" onClick={() => setCancelTarget(r)}>
                        {tr('Cancel')}
                      </AdminButton>
                    ),
                },
              ]}
              placeholder={
                <QueryState
                  status={history.status}
                  error={history.error}
                  onRetry={history.refetch}
                  copy={{ emptyTitle: tr('No changes yet'), emptyMessage: tr('The default value is in effect.'), errorTitle: tr('Could not load history'), service: 'AdminService' }}
                />
              }
              footer={
                history.status === 'ready' &&
                history.data && <Pagination page={historyPage} pageSize={history.data.pageSize} totalCount={history.data.totalCount} onPageChange={setHistoryPage} />
              }
            />
          </Panel>
        }
        side={
          <>
            <Panel title={tr('Setting')}>
              <DetailList>
                <DetailRow label={tr('Value in effect')}>{display(config.key, config.value)}</DetailRow>
                <DetailRow label={tr('Default value')}>{display(config.key, config.defaultValue)}</DetailRow>
                <DetailRow label={tr('Allowed values')}>{allowedText(config)}</DetailRow>
                <DetailRow label={tr('Description')}>{SETTING_CATALOG[config.key]?.description ?? config.description ?? '—'}</DetailRow>
                <DetailRow label={tr('Effective since')}>{formatDateTimeIct(config.effectiveFromUtc)}</DetailRow>
              </DetailList>
            </Panel>
            <Banner tone="info">
              {tr('Bookings pin parameters to their creation time; a scheduled change only affects bookings created after its effective date.')}
            </Banner>
          </>
        }
      />

      <ChangeValueDialog
        open={changeOpen}
        config={config}
        onClose={() => setChangeOpen(false)}
        onDone={(change) => {
          toast.show({ type: 'success', title: tr('Change scheduled'), message: tr('{0} → {1} from {2}.', settingName(config.key), display(config.key, change.value), formatDateTimeIct(change.effectiveFromUtc)) });
          setHighlightId(change.id);
          refresh();
        }}
      />
      <ActionDialog
        open={cancelTarget !== null}
        title={tr('Cancel scheduled change')}
        description={tr('Only changes not yet in effect can be cancelled. The row stays in history as Cancelled.')}
        confirmLabel={tr('Cancel change')}
        cancelLabel={tr('Keep')}
        destructive
        field={{ label: tr('Cancel reason'), required: true, requiredMessage: tr('A reason is required.'), maxLength: 1000 }}
        onClose={() => setCancelTarget(null)}
        onSubmit={async (reason) => {
          if (!cancelTarget) return;
          await adminSettingsApi.cancelChange(config.key, cancelTarget.id, { reason });
          toast.show({ type: 'success', title: tr('Change cancelled'), message: tr('The scheduled change of {0} was cancelled.', settingName(config.key)) });
          setHighlightId(cancelTarget.id);
          refresh();
        }}
      >
        {cancelTarget && (
          <div className="rounded-[2px] border border-(--admin-border-default)">
            <DetailRow label={tr('Change')}>
              {display(config.key, cancelTarget.previousValue)} → {display(config.key, cancelTarget.value)}{' '}{tr('from')}{' '}{formatDateTimeIct(cancelTarget.effectiveFromUtc)}
            </DetailRow>
            <DetailRow label={tr('Reason')}>{cancelTarget.reason}</DetailRow>
          </div>
        )}
      </ActionDialog>
    </>
  );
};
