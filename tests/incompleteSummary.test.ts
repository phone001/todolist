import test from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/core/app.ts';
import { FixedClock } from '../src/core/domain/clock.ts';

const now = Date.parse('2026-12-30T08:00:00+09:00');
const todayId = 'incomplete-summary-2026-12-30';
const tomorrowId = 'incomplete-summary-2026-12-31';
const todayAt = Date.parse('2026-12-30T23:00:00+09:00');

test('요약 예약은 현지 날짜별 미완료 일정만 계산하고 일정 변경 및 설정을 반영한다', async () => {
  const app = buildApp({ clock: new FixedClock(now, 'Asia/Seoul') });
  const { id } = await app.schedules.create({ title: '개별 제목', startAt: now + 60_000 });
  await app.schedules.create({
    title: '반복', startAt: now, recurrence: { rule: 'DAILY', count: 2 }, notifyAtStart: false,
  });
  const done = await app.schedules.create({ title: '완료', startAt: now, notifyAtStart: false });
  await app.schedules.toggleDone(done.id, true);
  const deleted = await app.schedules.create({ title: '삭제', startAt: now, notifyAtStart: false });
  await app.schedules.softDelete(deleted.id);
  const summary = (id: string) => app.notifications.activeRequests().find((request) => request.id === id);

  assert.equal(await app.settings.incompleteSummaryEnabled(), false);
  assert.equal(summary(todayId), undefined);
  await app.settings.setIncompleteSummaryEnabled(true);
  await app.incompleteSummary.sync();
  assert.deepEqual(summary(todayId), {
    id: todayId, at: todayAt, title: '오늘뭐해', body: '미완료한 2건의 작업이 남아있어요.',
  });
  assert.equal(summary(tomorrowId)?.body, '미완료한 1건의 작업이 남아있어요.');

  const item = await app.schedules.getById(id);
  assert.ok(item);
  await app.schedules.postponeOneDay(id, item.updatedAt);
  assert.equal(summary(todayId)?.body, '미완료한 1건의 작업이 남아있어요.');
  assert.equal(summary(tomorrowId)?.body, '미완료한 2건의 작업이 남아있어요.');

  await app.settings.setIncompleteSummaryEnabled(false);
  await app.incompleteSummary.sync();
  assert.equal(summary(todayId), undefined);
  assert.equal(summary(tomorrowId), undefined);
  assert.ok(app.notifications.activeRequests().some((request) => request.data?.scheduleId === id));
});

test('전역 설정과 OS 권한 복구, 지난 23시 및 이미 소비된 날짜를 처리한다', async () => {
  const clock = new FixedClock(now, 'Asia/Seoul');
  const app = buildApp({ clock });
  await app.schedules.create({ title: '작업', startAt: now, notifyAtStart: false });
  await app.settings.setIncompleteSummaryEnabled(true);
  app.notifications.setPermission('denied');
  await app.incompleteSummary.sync();
  assert.equal(app.notifications.activeCount(), 0);
  app.notifications.setPermission('granted');
  await app.incompleteSummary.sync();
  assert.equal(app.notifications.activeCount(), 1);
  await app.settings.setNotificationsEnabled(false);
  await app.incompleteSummary.sync();
  assert.equal(app.notifications.activeCount(), 0);
  await app.settings.setNotificationsEnabled(true);
  await app.incompleteSummary.sync();
  assert.equal(app.notifications.activeCount(), 1);
  await app.notifications.cancel(todayId);
  clock.set(todayAt);
  await app.incompleteSummary.sync();
  clock.set(now);
  await app.incompleteSummary.sync();
  assert.equal(app.notifications.activeCount(), 0);
});

test('23시 직전 현재 시간대 예약을 보존하고 0건이 된 미래 예약은 취소한다', async () => {
  const clock = new FixedClock(now, 'Asia/Seoul');
  const app = buildApp({ clock });
  await app.settings.setIncompleteSummaryEnabled(true);
  const { id } = await app.schedules.create({ title: '작업', startAt: now, notifyAtStart: false });
  await app.schedules.toggleDone(id, true);
  assert.equal(app.notifications.activeCount(), 0);
  await app.schedules.toggleDone(id, false);
  assert.equal(app.notifications.activeCount(), 1);
  clock.set(todayAt);
  await app.schedules.toggleDone(id, true);
  assert.equal(app.notifications.activeCount(), 1);
  await app.settings.setIncompleteSummaryEnabled(false);
  await app.incompleteSummary.sync();
  assert.equal(app.notifications.activeCount(), 0);
});
