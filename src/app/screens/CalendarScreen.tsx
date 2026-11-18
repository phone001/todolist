/**
 * 캘린더 — 금일 기준 월 달력. 연/월 이동 및 피커로 연도·월 검색 (F-02/05, AC-11/12).
 * 날짜 탭 → 그 날짜 일정 목록을 아래에 표시. 항목: 체크박스 + 제목(탭 → 상세).
 * 헤더 우측: 🔍 → 전역 검색(F-11, v1.12 진입점 이전 D-20(a)/P-54) · 「+」→ ScheduleEditor 신규 작성
 *   (F-01, logic §16.2). v1.9(F-26/P-67/D-29): 선택 날짜가 있으면 그 날짜 + 현재 시각으로 시작 일시를
 *   프리필한다(`combineDateWithTimeOfDay`, presetStartAt).
 * 월/기간 전환 로딩 중에는 브랜드 로딩 인디케이터(인라인) 를 그리드 영역에 오버레이 (F-17, logic §16.9.8 #3).
 *   월 헤더·이동 컨트롤·피커는 계속 조작 가능(오버레이 pointerEvents='none').
 * 바인딩: ScheduleService.findInRange / toggleDone → list·dashboard 무효화.
 * 환경 제약: react / react-native 의존 → 파이프라인 미실행(정적 리뷰).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useServices } from '../bootstrap/AppContext.tsx';
import { useShellStore } from '../state/stores.native.ts';
import { STACK_ROUTES, type RootStackParamList, type TabParamList } from '../navigation/routes.ts';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { parseSavedSchedule, savedCalendarView } from '../navigation/savedSchedule.ts';
import type { Category, Schedule } from '../../core/domain/types.ts';
import { combineDateWithTimeOfDay } from '../../core/domain/time.ts';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATEGORY_COLOR_FALLBACK } from '../../core/domain/categoryColor.ts';
import { AddScheduleButton, BrandHeader, BrandMark, colors, IconButton, mobileStyles, ScheduleCard } from '../components/mobileDesign.tsx';
import { BrandLoadingIndicator } from '../components/BrandLoadingIndicator.tsx';

type CalendarNavProp = NativeStackNavigationProp<RootStackParamList>;

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** 로컬 (연,월0-11,일) → 일 단위 비교 키. */
function dayKey(y: number, m: number, d: number): number {
  return y * 10000 + m * 100 + d;
}
function dayKeyOfTs(ts: number): number {
  const d = new Date(ts);
  return dayKey(d.getFullYear(), d.getMonth(), d.getDate());
}

export function CalendarScreen() {
  const { schedules, clock, categories } = useServices();
  const invalidate = useShellStore((s) => s.invalidate);
  const clearStale = useShellStore((s) => s.clearStale);
  const navigation = useNavigation<CalendarNavProp>();
  const route = useRoute<RouteProp<TabParamList, 'CalendarTab'>>();
  const tabNavigation = useNavigation<BottomTabNavigationProp<TabParamList, 'CalendarTab'>>();
  const consumedSavedRef = useRef<unknown>();
  const loadSeqRef = useRef(0);

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate() };
  }, []);
  const todayKey = dayKey(today.y, today.m, today.d);

  const [view, setView] = useState(() => ({ y: today.y, m: today.m }));
  const [selKey, setSelKey] = useState(todayKey);
  const [monthItems, setMonthItems] = useState<Schedule[]>([]);
  const [loadedMonth, setLoadedMonth] = useState<typeof view | null>(null);
  const [categoriesById, setCategoriesById] = useState(new Map<number, Category>());
  const [pickerOpen, setPickerOpen] = useState(false);
  // F-17: 월/기간 전환 로딩 상태(인라인 인디케이터 소스).
  const [loadingMonth, setLoadingMonth] = useState(true);
  const [monthError, setMonthError] = useState(false);

  /**
   * F-26(v1.9, D-29(a), logic §7.6): 선택 날짜(연/월/일) + 현재 시각(시/분)을 결합해 프리필 값을 만든다.
   * `selKey` 는 언제나 pickDay/goToday 로 설정되므로 "미선택" 상태는 존재하지 않는다(E-26-1 — 기본값=오늘).
   */
  const selectedDateAtMidnight = useCallback(() => {
    const y = Math.floor(selKey / 10000);
    const m = Math.floor((selKey % 10000) / 100);
    const d = selKey % 100;
    return new Date(y, m, d, 0, 0, 0, 0).getTime();
  }, [selKey]);

  const goAddSchedule = useCallback(() => {
    navigation.navigate(STACK_ROUTES.ScheduleEditor, {
      presetStartAt: combineDateWithTimeOfDay(selectedDateAtMidnight(), clock.now(), clock.timeZone()),
    });
  }, [navigation, selectedDateAtMidnight, clock]);

  useFocusEffect(useCallback(() => {
    let active = true;
    void categories.list().then((list) => {
      if (active) setCategoriesById(new Map(list.map((category) => [category.id, category])));
    }).catch(() => {});
    return () => { active = false; };
  }, [categories]));

  const load = useCallback(async (month = view) => {
    const seq = ++loadSeqRef.current;
    setLoadingMonth(true);
    setMonthError(false);
    try {
      const start = new Date(month.y, month.m, 1).getTime();
      const end = new Date(month.y, month.m + 1, 1).getTime();
      const page = await schedules.findInRange(start, end, undefined, 'startAt', 500, null);
      if (seq !== loadSeqRef.current) return;
      setMonthItems(page.items);
      setLoadedMonth(month);
    } catch {
      // 로드 실패 → 마지막 캐시 유지 + 에러/재시도 (E-02-2, E-17-7)
      if (seq === loadSeqRef.current) setMonthError(true);
    } finally {
      if (seq === loadSeqRef.current) setLoadingMonth(false);
    }
  }, [schedules, view]);

  useEffect(() => {
    void load();
  }, [load]);

  // 다른 화면(일정 추가/수정·삭제)이 list 를 무효화하면 포커스 복귀 시 재조회 (logic §16.3).
  useFocusEffect(
    useCallback(() => {
      const rawSaved = route.params?.savedSchedule;
      if (rawSaved !== undefined && rawSaved !== consumedSavedRef.current) {
        consumedSavedRef.current = rawSaved;
        tabNavigation.setParams({ savedSchedule: undefined });
        const saved = parseSavedSchedule(rawSaved);
        if (saved) {
          const next = savedCalendarView(saved);
          ++loadSeqRef.current;
          setView(next.view);
          setSelKey(next.selKey);
          clearStale('list');
          void load(next.view);
          return;
        }
      }
      if (useShellStore.getState().stale.list) {
        clearStale('list');
        void load();
      }
    }, [load, clearStale, route.params?.savedSchedule, tabNavigation]),
  );

  const monthMatches = loadedMonth?.y === view.y && loadedMonth?.m === view.m;
  const { days, categoryIds } = useMemo(() => {
    const monthDays = new Map<number, { categories: Set<number>; items: Schedule[] }>();
    const monthCategories = new Set<number>();
    if (monthMatches) {
      for (const item of monthItems) {
        const key = dayKeyOfTs(item.startAt);
        const day = monthDays.get(key) ?? { categories: new Set<number>(), items: [] };
        day.categories.add(item.categoryId);
        day.items.push(item);
        monthDays.set(key, day);
        monthCategories.add(item.categoryId);
      }
    }
    return { days: monthDays, categoryIds: monthCategories };
  }, [monthItems, monthMatches]);
  const selectedItems = days.get(selKey)?.items ?? [];

  const categoryColor = (id: number) => categoriesById.get(id)?.color ?? CATEGORY_COLOR_FALLBACK;
  const categoryName = (id: number) => categoriesById.get(id)?.name ?? '기타';
  const selectedLabel = new Date(selectedDateAtMidnight()).toLocaleDateString('ko-KR', {
    month: 'long', day: 'numeric', weekday: 'long',
  });

  const weeks = useMemo(() => {
    const firstWeekday = new Date(view.y, view.m, 1).getDay();
    const daysInMonth = new Date(view.y, view.m + 1, 0).getDate();
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    const rows: Array<Array<number | null>> = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
  }, [view.y, view.m]);

  const shiftMonth = (delta: number) => {
    setView((v) => {
      const n = v.m + delta;
      return { y: v.y + Math.floor(n / 12), m: ((n % 12) + 12) % 12 };
    });
  };

  const pickDay = (d: number) => {
    setSelKey(dayKey(view.y, view.m, d));
  };

  const goToday = () => {
    setView({ y: today.y, m: today.m });
    setSelKey(todayKey);
    setPickerOpen(false);
  };

  const toggle = async (s: Schedule) => {
    try {
      await schedules.toggleDone(s.id, !s.isDone);
      setMonthItems((prev) => prev.map((x) => (x.id === s.id ? { ...x, isDone: !x.isDone } : x)));
      invalidate('list', 'dashboard');
    } catch {
      // 저장 실패 → 상태 유지 (E-05-2)
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={mobileStyles.screen}>
      <ScrollView contentContainerStyle={[mobileStyles.content, styles.content]}>
        <BrandHeader>
          <IconButton icon="search" label="일정 검색" onPress={() => navigation.navigate(STACK_ROUTES.Search)} />
        </BrandHeader>
        <View style={styles.titleRow}>
          <BrandMark size={46} />
          <Text accessibilityRole="header" style={mobileStyles.title}>캘린더</Text>
        </View>
        <View style={styles.monthHeader}>
          <IconButton icon="left" label="이전 달" onPress={() => shiftMonth(-1)} />
          <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityLabel={`${view.y}년 ${view.m + 1}월, 연도 및 월 선택`}
            style={styles.monthLabel}>
            <Text style={mobileStyles.label}>{view.y}년 {view.m + 1}월</Text>
          </Pressable>
          <IconButton icon="right" label="다음 달" onPress={() => shiftMonth(1)} />
          <Pressable onPress={goToday} accessibilityRole="button" style={styles.today}>
            <Text style={mobileStyles.label}>오늘</Text>
          </Pressable>
        </View>
        <View style={[mobileStyles.card, styles.grid]}>
          <View style={styles.week}>
            {WEEKDAYS.map((weekday) => <Text key={weekday} style={[mobileStyles.muted, styles.weekday]}>{weekday}</Text>)}
          </View>
          {weeks.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.week}>
              {row.map((day, columnIndex) => {
                if (day === null) return <View key={columnIndex} style={styles.day} />;
                const key = dayKey(view.y, view.m, day);
                const selected = key === selKey;
                const ids = [...(days.get(key)?.categories ?? [])];
                const types = ids.map(categoryName).join(', ');
                return (
                  <Pressable key={columnIndex} onPress={() => pickDay(day)} accessibilityRole="button"
                    accessibilityLabel={`${view.m + 1}월 ${day}일${key === todayKey ? ', 오늘' : ''}${types ? `, 일정 유형 ${types}` : ''}`}
                    accessibilityState={{ selected }} style={styles.day}>
                    <Text style={[mobileStyles.body, styles.dayNumber, key === todayKey && styles.todayNumber, selected && styles.selected]}>{day}</Text>
                    <View style={styles.dots}>
                      {ids.slice(0, 3).map((id) => <View key={id} style={[styles.dot, { backgroundColor: categoryColor(id) }]} />)}
                      {ids.length > 3 && <Text style={styles.more}>+</Text>}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
        {categoryIds.size > 0 && (
          <View style={styles.legend}>
            {[...categoryIds].map((id) => (
              <View key={id} style={styles.legendItem}>
                <View style={[styles.legendDot, { backgroundColor: categoryColor(id) }]} />
                <Text style={mobileStyles.muted}>{categoryName(id)}</Text>
              </View>
            ))}
          </View>
        )}
        <View style={styles.selectedHeader}>
          <Text accessibilityRole="header" style={[mobileStyles.label, styles.selectedTitle]}>{selectedLabel}</Text>
          {monthMatches && <Text style={[mobileStyles.muted, styles.count]}>일정 {selectedItems.length}개</Text>}
        </View>
        <View>
          {selectedItems.map((schedule) => (
            <ScheduleCard key={schedule.id} schedule={schedule} category={categoriesById.get(schedule.categoryId)}
              onToggle={() => void toggle(schedule)}
              onOpen={() => navigation.navigate(STACK_ROUTES.ScheduleDetail, { scheduleId: schedule.id })} />
          ))}
          {selectedItems.length === 0 && !loadingMonth && !monthError && (
            <Text style={[mobileStyles.muted, styles.empty]}>일정이 없습니다</Text>
          )}
        </View>
        <View style={styles.loading}>
          <BrandLoadingIndicator variant="inline" loading={loadingMonth} endReason={monthError ? 'error' : 'success'}
            onRetry={() => void load()} testID="calendar-loading" />
          {monthError && <Pressable onPress={() => void load()} accessibilityRole="button" style={styles.empty}>
            <Text style={mobileStyles.label}>불러오지 못했어요 · 다시 시도</Text>
          </Pressable>}
        </View>
      </ScrollView>
      <AddScheduleButton onPress={goAddSchedule} />
      <Modal visible={pickerOpen} transparent animationType="fade" onRequestClose={() => setPickerOpen(false)}>
        <View style={styles.scrim}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPickerOpen(false)} accessible={false} />
          <View style={[mobileStyles.card, styles.picker]} accessibilityViewIsModal>
            <View style={styles.monthHeader}>
              <IconButton icon="left" label="이전 해" onPress={() => setView((value) => ({ ...value, y: value.y - 1 }))} />
              <Text style={mobileStyles.label}>{view.y}년</Text>
              <IconButton icon="right" label="다음 해" onPress={() => setView((value) => ({ ...value, y: value.y + 1 }))} />
            </View>
            <View style={styles.pickerMonths}>
              {Array.from({ length: 12 }, (_, month) => (
                <Pressable key={month} accessibilityRole="button" accessibilityState={{ selected: month === view.m }}
                  onPress={() => { setView((value) => ({ ...value, m: month })); setPickerOpen(false); }}
                  style={[styles.pickerMonth, month === view.m && styles.selected]}>
                  <Text style={mobileStyles.body}>{month + 1}월</Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={goToday} accessibilityRole="button" style={mobileStyles.action}>
              <Text style={mobileStyles.actionText}>오늘로 이동</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 82, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  monthHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  monthLabel: { flex: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  today: { borderRadius: 20, borderWidth: 1, borderColor: colors.peach, paddingVertical: 5, paddingHorizontal: 11 },
  grid: { padding: 7 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', paddingVertical: 4, fontWeight: '700' },
  day: { flex: 1, minHeight: 40, justifyContent: 'center', alignItems: 'center' },
  dayNumber: { minWidth: 32, textAlign: 'center', paddingVertical: 3, paddingHorizontal: 3, borderRadius: 9, overflow: 'hidden' },
  todayNumber: { backgroundColor: colors.tint, fontWeight: '800' },
  selected: { backgroundColor: colors.peach, fontWeight: '800' },
  dots: { flexDirection: 'row', gap: 3, minHeight: 9, alignItems: 'center' },
  dot: { width: 5, height: 5, borderRadius: 3 },
  more: { fontSize: 9, lineHeight: 9, color: colors.ink },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12, paddingVertical: 3 },
  legendItem: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  selectedHeader: { borderTopWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 9 },
  selectedTitle: { flex: 1, fontSize: 18 },
  count: { backgroundColor: colors.tint, borderRadius: 12, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4 },
  empty: { padding: 12 },
  loading: { alignItems: 'center' },
  scrim: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(45,28,19,0.35)' },
  picker: { padding: 14, gap: 10 },
  pickerMonths: { flexDirection: 'row', flexWrap: 'wrap' },
  pickerMonth: { width: '25%', alignItems: 'center', paddingVertical: 12, borderRadius: 10 },
});
