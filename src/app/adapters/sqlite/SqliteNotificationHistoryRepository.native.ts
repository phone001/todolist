import type { DB } from '@op-engineering/op-sqlite';
import type {
  NotificationHistoryEntry,
  NotificationHistoryRepository,
} from '../../services/notificationHistoryService.ts';

export class SqliteNotificationHistoryRepository implements NotificationHistoryRepository {
  private readonly db: DB;

  constructor(db: DB) {
    this.db = db;
  }

  async insert(entries: readonly NotificationHistoryEntry[]): Promise<void> {
    for (const { notificationId, occurredAt, title, body } of entries) {
      await this.db.execute(
        `INSERT INTO notification_history (notification_id, occurred_at, title, body)
         VALUES (?, ?, ?, ?) ON CONFLICT (notification_id, occurred_at) DO NOTHING`,
        [notificationId, occurredAt, title, body],
      );
    }
  }

  async pruneBefore(cutoff: number): Promise<void> {
    await this.db.execute('DELETE FROM notification_history WHERE occurred_at < ?', [cutoff]);
  }

  async listRecent(cutoff: number, now: number): Promise<NotificationHistoryEntry[]> {
    const result = await this.db.execute(
      `SELECT notification_id, occurred_at, title, body FROM notification_history
       WHERE occurred_at >= ? AND occurred_at <= ?
       ORDER BY occurred_at DESC, notification_id ASC`,
      [cutoff, now],
    );
    return (result.rows ?? []).map((row) => ({
      notificationId: row.notification_id as string,
      occurredAt: row.occurred_at as number,
      title: row.title as string,
      body: row.body as string | null,
    }));
  }
}
