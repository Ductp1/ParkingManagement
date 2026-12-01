import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminHolidaysApi } from '@/api/adminHolidaysApi';
import type { HolidayDto } from '@/types/adminHolidays';
import { ActionDialog } from '../../components/ActionDialog';
import { AdminButton } from '../../components/AdminButton';
import { CellMuted, CellText, CellTwoLine, DataTable, type DataTableColumn } from '../../components/DataTable';
import { FormDialog, type FormDialogSpec, type FormValues } from '../../components/FormDialog';
import { StateBlock } from '../../components/StateBlock';
import { ToolbarRow, ToolbarSelect } from '../../components/Toolbar';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useAdminToast } from '../../hooks/useAdminToast';
import { useListParams } from '../../hooks/useListParams';
import { formatNumber } from '../../utils/format';
import { MAX_HOLIDAY_YEAR, MIN_HOLIDAY_YEAR, currentIctYear, formatHolidayDate, holidayWeekday, holidayYearOptions, parseHolidayYear } from './holidayFormat';
import { ListScreen, QueryIssueState } from '../../components/PageLayout';

/** Tên ngày lễ tối đa 100 ký tự (cột Holidays.Name của PaymentDb). */
const NAME_MAX_LENGTH = 100;

const yearOf = (date: string): number => Number(date.slice(0, 4));

const ADD_HOLIDAY: FormDialogSpec = {
  title: tr('Add holiday'),
  description: tr('Holiday rates apply at every parking lot on this date.'),
  confirmLabel: tr('Add holiday'),
  fields: [
    {
      key: 'date',
      kind: 'date',
      label: tr('Date'),
      required: true,
      validate: (value) => {
        if (typeof value !== 'string' || value === '') return null;
        const year = yearOf(value);
        return year >= MIN_HOLIDAY_YEAR && year <= MAX_HOLIDAY_YEAR ? null : tr('Pick a date between {0} and {1}.', MIN_HOLIDAY_YEAR, MAX_HOLIDAY_YEAR);
      },
    },
    { key: 'name', kind: 'text', label: tr('Name'), required: true, maxLength: NAME_MAX_LENGTH, placeholder: tr('e.g. Reunification Day') },
  ],
};

/**
 * Access & Configuration / Holidays (US-071): ngày lễ toàn quốc dùng để áp giá ngày lễ khi báo giá.
 * Lọc theo năm (giữ trên URL ?year=), thêm ngày lễ, xóa có xác nhận. Không có số liệu mẫu: chỉ hiển thị dữ liệu API.
 */
export const HolidaysPage: React.FC = () => {
  const params = useListParams();
  const toast = useAdminToast();
  // Năm hiện tại theo ICT – chốt một lần khi mở màn.
  const [currentYear] = useState(currentIctYear);
  const year = parseHolidayYear(params.get('year'), currentYear);

  const query = useAdminQuery(() => adminHolidaysApi.list(year), [year], (rows) => rows.length === 0);
  const rows = query.status === 'ready' ? (query.data ?? []) : [];

  const [addKey, setAddKey] = useState<number | null>(null);
  const [toDelete, setToDelete] = useState<HolidayDto | null>(null);

  const add = async (values: FormValues) => {
    const date = String(values.date);
    const created = await adminHolidaysApi.create({ date, name: String(values.name).trim() });
    toast.show({ type: 'success', title: tr('Holiday added'), message: `${created.name} · ${formatHolidayDate(created.date)}` });
    if (yearOf(created.date) !== year) params.set({ year: yearOf(created.date) });
    else query.refetch();
  };

  const remove = async () => {
    if (!toDelete) return;
    await adminHolidaysApi.remove(toDelete.id);
    toast.show({ type: 'success', title: tr('Holiday deleted'), message: `${toDelete.name} · ${formatHolidayDate(toDelete.date)}` });
    query.refetch();
  };

  // Date / City theo % để cột Name luôn còn chỗ khi bảng hẹp (768px: bảng ~514px).
  const columns: DataTableColumn<HolidayDto>[] = [
    {
      key: 'date',
      header: tr('Date'),
      width: '20%',
      render: (r) => <CellTwoLine primary={formatHolidayDate(r.date)} secondary={holidayWeekday(r.date)} />,
    },
    { key: 'name', header: tr('Name'), render: (r) => <CellText>{r.name}</CellText> },
    { key: 'city', header: tr('City'), width: '18%', render: (r) => (r.city ? <CellText>{r.city}</CellText> : <CellMuted>{tr('Nationwide')}</CellMuted>) },
    {
      key: 'actions',
      header: '',
      width: 96,
      align: 'right',
      render: (r) => (
        <AdminButton variant="ghost" icon="trash" onClick={() => setToDelete(r)} aria-label={tr('Delete {0} ({1})', r.name, formatHolidayDate(r.date))}>
          {tr('Delete')}
        </AdminButton>
      ),
    },
  ];

  const placeholder = (() => {
    switch (query.status) {
      case 'loading':
        return <StateBlock type="loading" bare />;
      case 'empty':
        return <StateBlock type="empty" title={tr('No holidays in {0}', year)} message={tr('Add the public holidays for this year so holiday rates apply on those dates.')} bare />;
      case 'forbidden':
        return <StateBlock type="noPermission" message={tr('Only administrators can manage holidays.')} bare />;
      case 'notFound':
      case 'offline':
      case 'sessionExpired':
        return <QueryIssueState status={query.status} error={query.error} onRetry={query.refetch} bare />;
      case 'error':
      case 'unavailable':
        return (
          <StateBlock
            type="error"
            title={tr('Could not load holidays')}
            message={query.error?.problem ? query.error.message : tr('The holiday list could not be loaded. Try again.')}
            onRetry={query.refetch}
            bare
          />
        );
      default:
        return null;
    }
  })();

  return (
    <ListScreen
      title={tr('Holidays')}
      subtitle={rows.length > 0 ? tr('{0} {1} in {2} · holiday rates apply at every lot', formatNumber(rows.length), rows.length === 1 ? tr('holiday') : tr('holidays'), year) : undefined}
      actions={
        <AdminButton variant="onNavy" icon="plus" onClick={() => setAddKey(Date.now())}>
          {tr('Add holiday')}
        </AdminButton>
      }
      toolbar={
        <ToolbarRow>
          <ToolbarSelect
            label={tr('Year')}
            value={String(year)}
            width={120}
            options={holidayYearOptions(currentYear, year).map((y) => ({ value: String(y), label: String(y) }))}
            onChange={(value) => params.set({ year: Number(value) === currentYear ? null : value })}
          />
        </ToolbarRow>
      }
    >
      <DataTable columns={columns} rows={rows} rowKey={(r) => r.id} busy={query.isFetching && rows.length > 0} placeholder={placeholder} />

      {addKey !== null && <FormDialog key={addKey} spec={ADD_HOLIDAY} open onClose={() => setAddKey(null)} onSubmit={add} />}

      <ActionDialog
        open={toDelete !== null}
        title={tr('Delete holiday')}
        description={
          toDelete
            ? tr('{0} ({1}) will be removed. Quotes made after this will not apply holiday rates on that date.', toDelete.name, formatHolidayDate(toDelete.date))
            : undefined
        }
        confirmLabel={tr('Delete holiday')}
        destructive
        onClose={() => setToDelete(null)}
        onSubmit={remove}
      />
    </ListScreen>
  );
};
