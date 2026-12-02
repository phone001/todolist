import type { Clock } from '../domain/clock.ts';
import { localDateKey, localWallToEpoch, startOfLocalDay } from '../domain/time.ts';
import type { Logger, NotificationGateway } from '../ports/gateways.ts';
import type { ScheduleRepository } from '../ports/repositories.ts';
import type { SettingService } from './settingService.ts';

const KEY = 'notif.incompleteSummaryReservations';
const PREFIX = 'incomplete-summary-';
const ID_PATTERN = /^incomplete-summary-\d{4}-\d{2}-\d{2}$/;
const DAYS = 30;

interface Reservation {
  at: number;
  count: number;
  timeZone: string;
  consumed: boolean;
}

interface ReservationLog {
  observedAt: number;
  dates: Record<string, Reservation>;
}

interface SummaryDependencies {
  clock: Clock;
  settings: SettingService;
  schedules: ScheduleRepository;
  notifications: NotificationGateway;
  logger: Logger;
  listHistoryIds?: () => Promise<string[]>;
}

function parseLog(raw: string | null): ReservationLog {
  const empty: ReservationLog = { observedAt: 0, dates: {} };
  if (!raw) return empty;
  try {
    const value: Partial<ReservationLog> | null = JSON.parse(raw);
    if (!value?.dates || typeof value.dates !== 'object') return empty;
    for (const [id, reservation] of Object.entries(value.dates)) {
      if (ID_PATTERN.test(id) && reservation && Number.isSafeInteger(reservation.at)
        && Number.isSafeInteger(reservation.count) && typeof reservation.timeZone === 'string'
        && typeof reservation.consumed === 'boolean') {
        empty.dates[id] = reservation;
      }
    }
    empty.observedAt = Number.isSafeInteger(value.observedAt) ? value.observedAt! : 0;
  } catch {
    // Corrupt optional settings are ignored.
  }
  return empty;
}

export class IncompleteSummaryScheduler {
  private queue = Promise.resolve();

  private readonly d: SummaryDependencies;

  constructor(deps: SummaryDependencies) {
    this.d = deps;
  }

  sync(): Promise<void> {
    this.queue = this.queue.then(() => this.reconcile()).catch(() => {
      this.d.logger.log('warn', 'notification.summary.sync.failed');
    });
    return this.queue;
  }

  private async reconcile(): Promise<void> {
    const { clock, settings, schedules, notifications } = this.d;
    const now = clock.now();
    const timeZone = clock.timeZone();
    const enabled = await settings.incompleteSummaryEnabled()
      && await settings.notificationsEnabled()
      && notifications.getPermission() === 'granted';
    const savedLog = await settings.get(KEY);
    const log = parseLog(savedLog);
    const pending = new Set(await notifications.listPendingIds());
    const displayed = await this.displayedIds();
    const firstDay = startOfLocalDay(now, timeZone);
    const oldest = localDateKey(startOfLocalDay(now, timeZone, -DAYS), timeZone);
    const end = startOfLocalDay(now, timeZone, DAYS);
    const newest = localDateKey(end, timeZone);
    const wanted = new Map<string, Reservation>();

    if (enabled) {
      const counts = new Map<string, number>();
      for (const startAt of await schedules.findIncompleteStartTimes(firstDay, end)) {
        const date = localDateKey(startAt, timeZone);
        counts.set(date, (counts.get(date) ?? 0) + 1);
      }
      for (const date of [...counts.keys()].sort()) {
        const [year, month, day] = date.split('-').map(Number);
        const at = localWallToEpoch(year, month, day, 23, 0, timeZone);
        if (at > now) wanted.set(PREFIX + date, { at, count: counts.get(date)!, timeZone, consumed: false });
      }
    }

    for (const id of displayed) {
      if (!ID_PATTERN.test(id)) continue;
      const date = id.slice(PREFIX.length);
      if (date >= oldest && date < newest) {
        log.dates[id] = { ...log.dates[id], at: log.dates[id]?.at ?? now, count: 0, timeZone, consumed: true };
      }
    }
    for (const [id, prior] of Object.entries(log.dates)) {
      if (prior.at <= now || (!pending.has(id) && now < log.observedAt)) prior.consumed = true;
      const date = id.slice(PREFIX.length);
      if (date < oldest || date >= newest) delete log.dates[id];
    }
    log.observedAt = now;

    for (const id of pending) {
      if (!ID_PATTERN.test(id)) continue;
      const prior = log.dates[id];
      const sameZoneExpired = prior && prior.at <= clock.now() && prior.timeZone === timeZone && !displayed.has(id);
      const candidate = wanted.get(id);
      if (enabled && (sameZoneExpired || (candidate && !prior?.consumed))) continue;
      try {
        await notifications.cancel(id);
        pending.delete(id);
        if (prior && !prior.consumed) delete log.dates[id];
      } catch {
        this.d.logger.log('warn', 'notification.summary.cancel.failed');
      }
    }

    for (const [id, candidate] of wanted) {
      const prior = log.dates[id];
      if (prior?.consumed || candidate.at <= clock.now()) continue;
      if (pending.has(id) && prior?.at === candidate.at
        && prior.count === candidate.count && prior.timeZone === timeZone) continue;
      if (!pending.has(id) && pending.size >= notifications.timestampTriggerLimit) {
        this.d.logger.log('warn', 'notification.summary.capacity.reached');
        continue;
      }
      try {
        await notifications.schedule({
          id,
          at: candidate.at,
          title: '오늘뭐해',
          body: `미완료한 ${candidate.count}건의 작업이 남아있어요.`,
        });
        pending.add(id);
        log.dates[id] = candidate;
        await settings.set(KEY, JSON.stringify(log));
      } catch {
        this.d.logger.log('warn', 'notification.summary.schedule.failed');
      }
    }

    if (Object.keys(log.dates).length > 0 || savedLog !== null) {
      await settings.set(KEY, JSON.stringify(log));
    }
  }

  private async displayedIds(): Promise<Set<string>> {
    const reads = await Promise.allSettled([
      this.d.notifications.listDisplayedIds(),
      this.d.listHistoryIds?.() ?? Promise.resolve([]),
    ]);
    const ids = new Set<string>();
    for (const result of reads) {
      if (result.status === 'fulfilled') {
        for (const id of result.value) ids.add(id);
      } else {
        this.d.logger.log('warn', 'notification.summary.displayed.read.failed');
      }
    }
    return ids;
  }
}
