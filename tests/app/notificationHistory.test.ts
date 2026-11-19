import test from 'node:test';
import assert from 'node:assert/strict';
import { FixedClock } from '../../src/core/domain/clock.ts';
import { parseDisplayedNotification } from '../../src/app/adapters/notifications/displayedNotification.ts';
import {
  NotificationHistoryService,
  type NotificationHistoryEntry,
  type NotificationHistoryRepository,
} from '../../src/app/services/notificationHistoryService.ts';

const NOW = 1_795_000_000_000;
const CUTOFF = NOW - 259_200_000;

function entry(notificationId: string, occurredAt: number): NotificationHistoryEntry {
  return { notificationId, occurredAt, title: '', body: null };
}

test('Android의 게시 문자열과 iOS의 전달 숫자를 정규화한다', () => {
  assert.deepEqual(parseDisplayedNotification({ id: 'first', date: String(NOW) }), entry('first', NOW));
  assert.deepEqual(
    parseDisplayedNotification({ id: '', date: NOW + 0.7, notification: { id: 'fallback', title: ' 제목 ', body: ' ' } }),
    { ...entry('fallback', NOW), title: ' 제목 ' },
  );
  for (const date of [undefined, null, -0.1, Infinity, NaN, '1e3', '0x12', '1\n', '1.5', Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(parseDisplayedNotification({ id: 'invalid', date }), null);
  }
  assert.equal(parseDisplayedNotification({ date: NOW }), null);
});

test('최근 72시간 경계를 포함하고 재관측·트레이 정리 후에도 기존 이력을 유지한다', async () => {
  const repositoryEntries = new Map<string, NotificationHistoryEntry>();
  const key = (item: NotificationHistoryEntry) => JSON.stringify([item.notificationId, item.occurredAt]);
  const repository: NotificationHistoryRepository = {
    async insert(entries) {
      for (const item of entries) repositoryEntries.set(key(item), item);
    },
    async pruneBefore(cutoff) {
      for (const [id, item] of repositoryEntries) {
        if (item.occurredAt < cutoff) repositoryEntries.delete(id);
      }
    },
    async listRecent(cutoff, now) {
      return [...repositoryEntries.values()]
        .filter((item) => item.occurredAt >= cutoff && item.occurredAt <= now)
        .sort((a, b) => b.occurredAt - a.occurredAt || a.notificationId.localeCompare(b.notificationId));
    },
  };
  const expected = [entry('id', NOW), entry('same-time', NOW), entry('id', CUTOFF)];
  let displayed = [expected[2], expected[1], entry('future', NOW + 1), expected[0], entry('old', CUTOFF - 1), expected[0]];
  const clock = new FixedClock(NOW);
  const source = { listDisplayed: async () => displayed };
  const service = new NotificationHistoryService(source, repository, clock);
  await Promise.all([service.refresh(), service.refresh()]);
  assert.equal(repositoryEntries.size, 3);
  assert.deepEqual((await service.refresh()).entries, expected);
  displayed = [];
  const reopened = new NotificationHistoryService(source, repository, clock);
  assert.deepEqual((await reopened.refresh()).entries, expected);
  clock.advance(1);
  assert.deepEqual((await reopened.refresh()).entries, expected.slice(0, 2));
});

test('OS 조회 실패와 SQLite 조회 실패를 빈 목록과 구별하고 재시도한다', async () => {
  let displayedFails = true;
  let readFails = false;
  const entries = [entry('retained', NOW)];
  const service = new NotificationHistoryService({
    async listDisplayed() {
      if (displayedFails) throw new Error('OS read failed');
      return [];
    },
  }, {
    async insert() {},
    async pruneBefore() {},
    async listRecent() {
      if (readFails) throw new Error('SQLite read failed');
      return entries;
    },
  }, new FixedClock(NOW));

  assert.deepEqual(await service.refresh(), { entries, failed: true });
  displayedFails = false;
  readFails = true;
  assert.deepEqual(await service.refresh(), { entries: null, failed: true });
  readFails = false;
  assert.deepEqual(await service.refresh(), { entries, failed: false });
});
