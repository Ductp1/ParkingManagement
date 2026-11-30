import { describe, expect, it } from 'vitest';
import type { NotificationDto } from '@/types/notification';
import { groupNotifications } from './notificationGroups';

const n = (id: number, templateKey: string, path: string | null, createdAtUtc: string, isRead = false): NotificationDto => ({
  id, channel: 'InApp', templateKey, title: `T${id}`, body: 'B', dataJson: path ? JSON.stringify({ adminPath: path }) : null,
  status: 'Sent', isRead, createdAtUtc,
});

describe('groupNotifications', () => {
  it('groups by the screen they open, newest first, ignoring the #anchor', () => {
    const groups = groupNotifications([
      n(1, 'KYB_SUBMITTED', '/admin/operations/kyb-review/7', '2026-11-30T01:00:00Z', true),
      n(2, 'PARTNER_APPLICATION_SUBMITTED', '/admin/operations/partner-onboarding/3', '2026-11-30T02:00:00Z'),
      n(3, 'KYB_FIELD_SURVEY_RECORDED', '/admin/operations/kyb-review/7#field-survey', '2026-11-30T03:00:00Z'),
      n(4, 'OTHER', null, '2026-11-30T00:30:00Z'),
      n(5, 'OTHER', null, '2026-11-30T00:20:00Z'),
    ]);

    expect(groups.map((g) => g.key)).toEqual(['/admin/operations/kyb-review/7', '/admin/operations/partner-onboarding/3', 'id:4', 'id:5']);
    expect(groups[0].latest.id).toBe(3);
    expect(groups[0].items.map((i) => i.id)).toEqual([3, 1]);
    expect(groups[0].unread.map((i) => i.id)).toEqual([3]);
    expect(groups.map((g) => g.category)).toEqual(['Lot KYB', 'Partner', 'Other', 'Other']);
  });
});
