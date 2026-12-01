import React, { useState } from 'react';
import { tr } from '@/i18n';
import { adminCommunicationsApi } from '@/api/adminCommunicationsApi';
import { NotificationChannel } from '@/types/adminEnums';
import type { AdminUserSummaryDto } from '@/types/adminUsers';
import type { NotificationTemplateDto } from '@/types/notification';
import { AdminTitleBar } from '../../layout/AdminTitleBar';
import { Banner } from '../../components/Banner';
import { DetailColumns } from '../../components/PageLayout';
import { Panel } from '../../components/Panel';
import { DetailRow } from '../../components/DetailRow';
import { AdminButton } from '../../components/AdminButton';
import { AdminDialog } from '../../components/AdminDialog';
import { SelectField, TextAreaField, TextField } from '../../components/FormFields';
import { UserPicker } from '../../components/UserPicker';
import { useAdminQuery } from '../../hooks/useAdminQuery';
import { useAdminToast } from '../../hooks/useAdminToast';
import { humanizeEnum } from '../../utils/enumLabels';

interface ComposeForm {
  user: AdminUserSummaryDto | null;
  channel: string;
  template: string;
  title: string;
  body: string;
}

const EMPTY: ComposeForm = { user: null, channel: NotificationChannel.InApp, template: '', title: '', body: '' };

const templateId = (t: NotificationTemplateDto) => `${t.key}|${t.language}`;
const LANGUAGE: Record<string, string> = { vi: tr('Vietnamese'), en: tr('English') };

/** "BOOKING_CONFIRMED" → "Booking confirmed". */
const templateName = (key: string) => {
  const words = key.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const validate = (f: ComposeForm): Partial<Record<keyof ComposeForm, string>> => {
  const e: Partial<Record<keyof ComposeForm, string>> = {};
  if (!f.user) e.user = tr('Choose a recipient.');
  if (!f.channel) e.channel = tr('Choose a channel.');
  if (!f.template) e.template = tr('Choose a template.');
  if (f.title.trim() === '') e.title = tr('A title is required.');
  if (f.body.trim() === '') e.body = tr('A message is required.');
  return e;
};

/** Communications / Send notification – POST /api/v1/notifications/send (NotificationService); nội dung gửi đúng như preview. */
export const SendNotificationPage: React.FC = () => {
  const toast = useAdminToast();
  const [form, setForm] = useState<ComposeForm>(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const templates = useAdminQuery(() => adminCommunicationsApi.templates(), []);

  const errors = validate(form);
  const err = (k: keyof ComposeForm) => (submitted ? errors[k] ?? null : null);
  const set = <K extends keyof ComposeForm>(k: K) => (v: ComposeForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const channelTemplates = (templates.data ?? []).filter((t) => t.channel === form.channel);

  /** Chọn mẫu → điền sẵn tiêu đề và nội dung (sửa được, thay các chỗ {…} trước khi gửi). */
  const pickTemplate = (id: string) => {
    const found = channelTemplates.find((t) => templateId(t) === id);
    setForm((f) => ({ ...f, template: id, title: found?.title ?? f.title, body: found?.body ?? f.body }));
  };

  const send = async () => {
    if (!form.user) return;
    setSending(true);
    setApiError(null);
    try {
      const res = await adminCommunicationsApi.send({
        userId: form.user.id,
        channel: form.channel as NotificationChannel,
        templateKey: form.template.split('|')[0],
        title: form.title.trim(),
        body: form.body.trim(),
      });
      // API trả 200 kể cả khi gửi thất bại → phải đọc status.
      if (res.status === 'Failed') {
        setApiError(tr('The message was not sent. {0}', res.message));
        toast.show({ type: 'error', title: tr('Notification not sent'), message: res.message });
        return;
      }
      toast.show(
        res.status === 'Pending'
          ? { type: 'error', title: tr('Not delivered yet'), message: tr('The system will try again. {0}', res.message) }
          : { type: 'success', title: tr('Notification sent'), message: tr('Delivered to {0}.', form.user.fullName) }
      );
      setConfirmOpen(false);
      setForm(EMPTY);
      setSubmitted(false);
    } catch (e: unknown) {
      setApiError(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <AdminTitleBar title={tr('Send notification')} subtitle={tr('Message to one user')} />
      <Banner tone="info">{tr('The message is delivered through the chosen channel. In-app messages arrive in real time.')}</Banner>
      <DetailColumns
        main={
          <Panel title={tr('Compose')}>
            <div className="flex flex-col gap-4">
              <UserPicker label={tr('Recipient')} value={form.user} onChange={set('user')} error={err('user')} />
              <div className="grid grid-cols-2 gap-3">
                <SelectField
                  label={tr('Channel')}
                  required
                  value={form.channel}
                  onChange={(channel) => setForm((f) => ({ ...f, channel, template: '' }))}
                  options={Object.values(NotificationChannel).map((c) => ({ value: c, label: humanizeEnum(c) }))}
                  error={err('channel')}
                />
                <SelectField
                  label={tr('Template')}
                  required
                  value={form.template}
                  onChange={pickTemplate}
                  disabled={templates.status === 'loading'}
                  options={channelTemplates.map((t) => ({ value: templateId(t), label: `${templateName(t.key)} (${LANGUAGE[t.language] ?? t.language})` }))}
                  helper={templates.error ? tr('Templates could not be loaded.') : tr('Replace the {…} placeholders before sending.')}
                  error={err('template')}
                />
              </div>
              <TextField label={tr('Title')} required value={form.title} onChange={set('title')} maxLength={200} error={err('title')} />
              <TextAreaField label={tr('Message')} required value={form.body} onChange={set('body')} maxLength={2000} error={err('body')} />
              <div className="flex justify-end">
                <AdminButton
                  icon="send"
                  onClick={() => {
                    setSubmitted(true);
                    setApiError(null);
                    if (Object.keys(errors).length === 0) setConfirmOpen(true);
                  }}
                >
                  {tr('Send')}
                </AdminButton>
              </div>
            </div>
          </Panel>
        }
        side={
          <Panel title={tr('Preview')} description={tr('Title and message as the user will see them')}>
            <div className="flex flex-col gap-1 rounded-[2px] border border-(--admin-border-default) bg-(--admin-surface-selected) p-3">
              <span className="adm-type-body-strong text-(--admin-text-primary)">{form.title || '—'}</span>
              <span className="adm-type-body-regular-12 whitespace-pre-wrap text-(--admin-text-secondary)">{form.body || '—'}</span>
              <span className="adm-type-body-small text-(--admin-text-placeholder)">{humanizeEnum(form.channel)}{' '}{tr('· now')}</span>
            </div>
          </Panel>
        }
      />
      <AdminDialog
        open={confirmOpen}
        title={tr('Send notification?')}
        description={tr('This sends the message now.')}
        onClose={() => setConfirmOpen(false)}
        onConfirm={send}
        confirmLabel={tr('Send now')}
        submitting={sending}
        error={apiError}
      >
        <div className="rounded-[2px] border border-(--admin-border-default)">
          <DetailRow label={tr('Recipient')}>{form.user?.fullName}</DetailRow>
          <DetailRow label={tr('Channel')}>{humanizeEnum(form.channel)}</DetailRow>
          <DetailRow label={tr('Title')}>{form.title}</DetailRow>
        </div>
      </AdminDialog>
    </>
  );
};
