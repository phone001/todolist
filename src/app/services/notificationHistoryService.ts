import type { Clock } from '../../core/domain/clock.ts';

export interface NotificationHistoryEntry {
  notificationId: string;
  occurredAt: number;
  title: string;
  body: string | null;
}

export interface DisplayedNotificationSource {
  listDisplayed(): Promise<readonly NotificationHistoryEntry[]>;
}

export interface NotificationHistoryRepository {
  insert(entries: readonly NotificationHistoryEntry[]): Promise<void>;
  pruneBefore(cutoff: number): Promise<void>;
  listRecent(cutoff: number, now: number): Promise<NotificationHistoryEntry[]>;
}

export interface NotificationHistoryResult {
  entries: NotificationHistoryEntry[] | null;
  failed: boolean;
}

const HISTORY_WINDOW_MS = 72 * 60 * 60 * 1000;

export class NotificationHistoryService {
  private queue = Promise.resolve();
  private readonly source: DisplayedNotificationSource;
  private readonly repository: NotificationHistoryRepository;
  private readonly clock: Clock;

  constructor(
    source: DisplayedNotificationSource,
    repository: NotificationHistoryRepository,
    clock: Clock,
  ) {
    this.source = source;
    this.repository = repository;
    this.clock = clock;
  }

  refresh(): Promise<NotificationHistoryResult> {
    const result = this.queue.then(() => this.refreshOnce());
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }

  private async refreshOnce(): Promise<NotificationHistoryResult> {
    const now = this.clock.now();
    const cutoff = now - HISTORY_WINDOW_MS;
    let failed = false;
    try {
      const displayed = await this.source.listDisplayed();
      await this.repository.insert(displayed.filter(({ occurredAt }) => occurredAt >= cutoff && occurredAt <= now));
    } catch {
      failed = true;
    }

    try {
      await this.repository.pruneBefore(cutoff);
    } catch {
      failed = true;
    }

    try {
      return { entries: await this.repository.listRecent(cutoff, now), failed };
    } catch {
      return { entries: null, failed: true };
    }
  }
}
