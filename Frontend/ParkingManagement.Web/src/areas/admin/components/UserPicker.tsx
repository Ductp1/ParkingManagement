import React, { useState } from 'react';
import { tr } from '@/i18n';
import type { AdminUserSummaryDto } from '@/types/adminUsers';
import { useAllUsers } from '../hooks/useAllUsers';
import { AdminButton } from './AdminButton';
import { TextField } from './FormFields';

const MAX_MATCHES = 8;
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();

interface UserPickerProps {
  label: string;
  value: AdminUserSummaryDto | null;
  onChange: (user: AdminUserSummaryDto | null) => void;
  error?: string | null;
}

/** Chọn một người dùng bằng tên hoặc email. */
export const UserPicker: React.FC<UserPickerProps> = ({ label, value, onChange, error }) => {
  const [search, setSearch] = useState('');
  const query = useAllUsers();

  if (value) {
    return (
      <div className="flex items-end justify-between gap-2">
        <TextField label={label} value={`${value.fullName}${value.email ? ` · ${value.email}` : ''}`} readOnly />
        <AdminButton variant="ghost" onClick={() => onChange(null)}>
          {tr('Change')}
        </AdminButton>
      </div>
    );
  }

  const term = fold(search.trim());
  const matches = term
    ? (query.data ?? []).filter((u) => fold(`${u.fullName} ${u.email ?? ''}`).includes(term)).slice(0, MAX_MATCHES)
    : [];
  const helper =
    query.status === 'loading'
      ? tr('Loading users…')
      : query.error
        ? tr('The user list could not be loaded.')
        : term && matches.length === 0
          ? tr('No user matches.')
          : tr('Type a name or an email.');

  return (
    <div className="flex flex-col gap-1">
      <TextField label={label} required value={search} onChange={setSearch} helper={helper} error={error} />
      {matches.length > 0 && (
        <ul className="m-0 flex list-none flex-col border border-(--admin-border-default) p-0">
          {matches.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => {
                  onChange(u);
                  setSearch('');
                }}
                className="adm-type-body-default adm-tr-colors w-full cursor-pointer px-3 py-1.5 text-left text-(--admin-text-primary) hover:bg-(--admin-surface-selected)"
              >
                {u.fullName}
                <span className="text-(--admin-text-secondary)">{u.email ? ` · ${u.email}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
