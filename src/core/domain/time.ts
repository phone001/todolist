/**
 * 타임존 인지 날짜 경계 계산.
 * 설계 근거: document/architect/logic.md 7 (DashboardService), 정책 P-16/P-17.
 * 저장은 epoch ms(UTC), 날짜 경계는 사용자 로컬 자정 기준.
 */

export const DAY_MS = 86_400_000;

interface WallParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number;
  minute: number;
  second: number;
}

let wallFormatter: { timeZone: string; formatter: Intl.DateTimeFormat } | undefined;

function wallParts(ts: number, timeZone: string): WallParts {
  if (wallFormatter?.timeZone !== timeZone) {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    wallFormatter = { timeZone, formatter };
  }
  const out: Record<string, number> = {};
  for (const p of wallFormatter.formatter.formatToParts(new Date(ts))) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year,
    month: out.month,
    day: out.day,
    hour: out.hour,
    minute: out.minute,
    second: out.second,
  };
}

/** 주어진 시각에서 해당 타임존의 UTC 오프셋(ms). local = utc + offset. */
export function timeZoneOffsetMs(ts: number, timeZone: string): number {
  const w = wallParts(ts, timeZone);
  const asIfUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute, w.second);
  return asIfUtc - Math.floor(ts / 1000) * 1000;
}

/** timeZone 기준 ts 가 속한 로컬 날짜의 자정(00:00:00.000) 의 epoch ms. */
export function startOfLocalDay(ts: number, timeZone: string, daysFromToday = 0): number {
  const w = wallParts(ts, timeZone);
  return resolveWallTime(Date.UTC(w.year, w.month - 1, w.day + daysFromToday), timeZone);
}

/** Resolve a local wall time like Date setters: use the earlier fold or advance across a gap. */
function resolveWallTime(wallTime: number, timeZone: string): number {
  const offsets = new Set([
    timeZoneOffsetMs(wallTime - DAY_MS, timeZone),
    timeZoneOffsetMs(wallTime + DAY_MS, timeZone),
  ]);
  const candidates = [...offsets].map((offset) => wallTime - offset).sort((a, b) => a - b);
  return candidates.find((candidate) => candidate + timeZoneOffsetMs(candidate, timeZone) === wallTime)
    ?? candidates[candidates.length - 1];
}

export function addLocalCalendarDays(ts: number, days: number, timeZone: string): number {
  const w = wallParts(ts, timeZone);
  const milliseconds = ((ts % 1000) + 1000) % 1000;
  return resolveWallTime(Date.UTC(w.year, w.month - 1, w.day + days, w.hour, w.minute, w.second, milliseconds), timeZone);
}

export function endOfLocalDayExclusive(ts: number, timeZone: string): number {
  return startOfLocalDay(ts, timeZone, 1);
}

export function localDateKey(ts: number, timeZone: string): string {
  const { year, month, day } = wallParts(ts, timeZone);
  return [String(year).padStart(4, '0'), String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}

/**
 * 로컬 wall-clock 입력(연/월/일/시/분)을 epoch ms(UTC)로 변환.
 * 설계 근거: document/architect/logic.md §16.3.1 「날짜/시간 입력 방식 결정」, P-16.
 * - timeZoneOffsetMs DST 보정을 재사용한다.
 * - 유효하지 않은 입력(범위 이탈 수치)은 Date.UTC의 자동 정규화에 맡긴다.
 */
export function localWallToEpoch(
  year: number,
  month: number, // 1-12
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): number {
  return resolveWallTime(Date.UTC(year, month - 1, day, hour, minute), timeZone);
}

/**
 * F-26(v1.9 신규, P-67, D-29, logic §7.6). `dateTs` 의 연/월/일 + `timeOfDayTs` 의 시/분을
 * 결합해 새 epoch ms 를 만든다. 캘린더 "+" 버튼(선택 날짜 + 현재 시각) / 대시보드 FAB(구 OI-19,
 * 기준 날짜 + 현재 시각) 프리필 공통 계산에 사용한다 — 두 시각의 성분을 조합하는 얇은 래퍼.
 */
export function combineDateWithTimeOfDay(dateTs: number, timeOfDayTs: number, timeZone: string): number {
  const datePart = wallParts(dateTs, timeZone);
  const timePart = wallParts(timeOfDayTs, timeZone);
  return localWallToEpoch(datePart.year, datePart.month, datePart.day, timePart.hour, timePart.minute, timeZone);
}

/** 단순 반복(D-05)에서 다음 발생 시각. */
export function advanceByRule(
  ts: number,
  rule: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY',
  timeZone: string,
): number {
  if (rule === 'DAILY') return ts + DAY_MS;
  if (rule === 'WEEKLY') return ts + 7 * DAY_MS;

  const w = wallParts(ts, timeZone);
  let year = w.year;
  let month = w.month; // 1-12
  if (rule === 'MONTHLY') {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  } else {
    year += 1;
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const day = Math.min(w.day, daysInMonth);
  const asIfUtc = Date.UTC(year, month - 1, day, w.hour, w.minute, w.second);
  return asIfUtc - timeZoneOffsetMs(asIfUtc, timeZone);
}
