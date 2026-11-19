import type { NotificationHistoryEntry } from '../../services/notificationHistoryService.ts';

interface DisplayedNotificationFields {
  id?: unknown;
  date?: unknown;
  notification?: { id?: unknown; title?: unknown; body?: unknown };
}

function nonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function parseDisplayedNotification(item: DisplayedNotificationFields): NotificationHistoryEntry | null {
  const { id, date, notification } = item;
  const notificationId = nonBlankString(id) ? id : notification?.id;
  const dateNumber = typeof date === 'string' && date.length > 0 && !/\D/.test(date) ? Number(date) : date;
  if (!nonBlankString(notificationId) || typeof dateNumber !== 'number' || dateNumber < 0) return null;
  const occurredAt = Math.floor(dateNumber);
  if (!Number.isSafeInteger(occurredAt)) return null;

  return {
    notificationId,
    occurredAt,
    title: nonBlankString(notification?.title) ? notification.title : '',
    body: nonBlankString(notification?.body) ? notification.body : null,
  };
}
