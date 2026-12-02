/**
 * 오늘 — 기준 날짜(F-20) 일정 리스트 + 진행률 한 줄(F-21) + 날짜별 접이식 검색(F-22).
 * 상단: 좌/우 화살표로 ±1일 이동, 오늘이 아니면 "오늘로" 복귀 — 한 줄에 컴팩트하게 배치(F-20 v1.6).
 * 그 아래 진행률 한 줄("M / N 완료" + progress bar; 미래 날짜는 "일정 N건"만),
 * 접이식 검색(검색 아이콘 탭 → 펼침, 제목·메모 실시간 필터), 완료된 일정 숨기기 토글(F-25, v1.9),
 * 요약 상세(완료율), 기준 날짜 일정 목록(완료 시 하단 이동, F-10 개정 v1.9).
 * 각 항목: 체크박스 + 제목. 스와이프 → 수정 / 삭제(반복 회차면 3-옵션 액션시트, F-24 v1.9).
 * FAB / 빈 상태「일정 추가」→ ScheduleEditor. 기준 날짜가 오늘이 아니면 presetStartAt 동반
 * (구 OI-19, v1.9 F-26 과 동일 규칙으로 통일 — `combineDateWithTimeOfDay`).
 * 최초·날짜 이동 집계 로딩 중에는 브랜드 로딩 인디케이터(인라인) 노출 (F-17, logic §16.9.8 #2).
 *
 * 설계 근거: document/architect/logic.md v1.16 §7.1 / §7.4 / §7.5 / §7.6 / §16.3.3 / §16.3.7 / §18.6.
 * 코어 무변경(F-10/F-25): DashboardService.getSummary / ScheduleService.findInRange 를 그대로 재사용.
 * 표시 파이프라인 순서(고정, 순서를 바꾸지 말 것): filterByInlineQuery → filterHideCompleted → applyCompletionOrder.
 * 상태(referenceDate / inlineQuery / searchExpanded)는 화면 로컬 — 영구 저장하지 않음(P-45 / P-50 / P-53).
 * hideCompleted 는 예외 — `dashboard.hideCompleted` APP_SETTING 키로 설정 화면과 공유·영속(D-28(a)).
 * 환경 제약: react / react-native 의존 → 파이프라인 미실행(정적 리뷰).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useServices } from '../bootstrap/AppContext.tsx';
import { useShellStore } from '../state/stores.native.ts';
import { SETTING_KEYS } from '../state/bindings.ts';
import { STACK_ROUTES, type RootStackParamList, type TabParamList } from '../navigation/routes.ts';
import type { Category, Schedule } from '../../core/domain/types.ts';
import type { DashboardSummary } from '../../core/services/dashboardService.ts';
import { combineDateWithTimeOfDay, endOfLocalDayExclusive } from '../../core/domain/time.ts';
import {
  applyCompletionOrder,
  DASHBOARD_ALL_HIDDEN_TEXT,
  DASHBOARD_EMPTY_TEXT,
  DASHBOARD_INLINE_SEARCH_DEBOUNCE_MS,
  DASHBOARD_SEARCH_EMPTY_TEXT,
  dashboardListEmptyState,
  filterByInlineQuery,
  filterHideCompleted,
  isFreshLoadSequence,
  isFutureDate,
  resolveMidnightRollover,
  resolveSearchToggle,
  resolveTodayStart,
  stepReferenceDate,
} from './dashboardViewModel.ts';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { parseSavedSchedule, savedDashboardView } from '../navigation/savedSchedule.ts';
import { AddScheduleButton, BrandHeader, colors, IconButton, mobileStyles, ScheduleCard } from '../components/mobileDesign.tsx';
import { SwipeableRow } from './SwipeableRow.tsx';
import { ProgressLine } from '../components/ProgressLine.tsx';
import { BrandLoadingIndicator } from '../components/BrandLoadingIndicator.tsx';

type DashboardNavProp = NativeStackNavigationProp<RootStackParamList>;

const DASHBOARD_LIST_LIMIT = 200;

const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'];
const WEEKDAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
type StatusFilter = 'all' | 'pending' | 'done';

function parseHideCompleted(raw: string | null): boolean {
  if (raw === null) return false;
  try {
    return JSON.parse(raw) === true;
  } catch {
    return false;
  }
}

export function DashboardScreen() {
  const { schedules, dashboard, categories, settings, clock } = useServices();
  const setDashboard = useShellStore((s) => s.setDashboard);
  const invalidate = useShellStore((s) => s.invalidate);
  const clearStale = useShellStore((s) => s.clearStale);
  const navigation = useNavigation<DashboardNavProp>();
  const route = useRoute<RouteProp<TabParamList, 'DashboardTab'>>();
  const tabNavigation = useNavigation<BottomTabNavigationProp<TabParamList, 'DashboardTab'>>();
  const consumedSavedRef = useRef<unknown>();
  const tz = clock.timeZone();

  const [items, setItems] = useState<Schedule[]>([]);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  // F-10 §7.3: 유형 배지 소스 — categories.list() 를 요약/목록과 병렬 조회해 Map 으로 파생.
  const [categoriesById, setCategoriesById] = useState<Map<number, Category>>(new Map());
  const [loadedDate, setLoadedDate] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // F-17: 최초/날짜 이동 집계 로딩 상태(인라인 인디케이터 소스). 새로고침(RefreshControl)에는 사용하지 않는다.
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  // F-20: 기준 날짜(로컬 자정 epoch ms). 기본값 = 오늘. 영구 저장하지 않는다(P-45).
  const [referenceDate, setReferenceDate] = useState<number>(() =>
    resolveTodayStart(clock.now(), tz),
  );
  // F-22: 접이식 검색 상태(화면 로컬, 영구 저장 없음 P-50/P-53). 기본 접힘.
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [inlineQuery, setInlineQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  // F-25(v1.9): 완료된 일정 숨기기 — 대시보드·설정 공유 상태(D-28(a)). 기본 false(모두 표시).
  const [hideCompleted, setHideCompleted] = useState(false);

  const [status, setStatus] = useState<StatusFilter>('all');
  const prevTodayStartRef = useRef<number>(referenceDate); // 자정 롤오버 판별용(P-46)
  const activeDateRef = useRef(referenceDate);
  const loadSeqRef = useRef(0); // 연속 탭 stale 응답 폐기용(E-20-4)

  const selectDate = useCallback((date: number) => {
    if (date === activeDateRef.current) return;
    activeDateRef.current = date;
    ++loadSeqRef.current;
    setStatus('all');
    setReferenceDate(date);
    setLoadError(false);
    setInitialLoading(true);
  }, []);

  const week = useMemo(() => {
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short' });
    const day = new Intl.DateTimeFormat('ko-KR', { timeZone: tz, day: 'numeric' });
    const label = new Intl.DateTimeFormat('ko-KR', { timeZone: tz, month: 'long', day: 'numeric', weekday: 'long' });
    const offset = WEEKDAY_KEYS.indexOf(weekday.format(referenceDate));
    let monday = referenceDate;
    for (let i = 0; i < offset; i++) monday = stepReferenceDate(monday, -1, tz);
    return WEEKDAYS.map((name, index) => {
      const date = index === 0 ? monday : stepReferenceDate(monday, 1, tz);
      monday = date;
      return { date, name, day: day.format(date).replace(/[^0-9]/g, ''), label: label.format(date) };
    });
  }, [referenceDate, tz]);

  const todayStartValue = resolveTodayStart(clock.now(), tz);
  const isToday = referenceDate === todayStartValue;
  // F-21: 미래 날짜면 진행률 한 줄이 progress bar·완료 수를 숨긴다(P-52 / D-19(a) / AC-68). 순수 표시 조건.
  const isFuture = isFutureDate(referenceDate, todayStartValue);

  // F-22: 인라인 검색 디바운스(§16.3.7, DASHBOARD_INLINE_SEARCH_DEBOUNCE_MS).
  useEffect(() => {
    const id = setTimeout(
      () => setDebouncedQuery(inlineQuery),
      DASHBOARD_INLINE_SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(id);
  }, [inlineQuery]);

  // F-25(v1.9, D-28(a)): 마운트/포커스 시마다 공유 키를 다시 읽어 설정 화면에서 바꾼 값을 반영한다.
  const loadHideCompleted = useCallback(async () => {
    try {
      const raw = await settings.get(SETTING_KEYS.hideCompletedSchedules);
      setHideCompleted(parseHideCompleted(raw));
    } catch {
      // 조회 실패 → 기존 상태 유지(안전한 저하)
    }
  }, [settings]);

  useEffect(() => {
    void loadHideCompleted();
  }, [loadHideCompleted]);

  useFocusEffect(
    useCallback(() => {
      void loadHideCompleted();
    }, [loadHideCompleted]),
  );

  const load = useCallback(async (date = referenceDate) => {
    if (date !== activeDateRef.current) return;
    const seq = ++loadSeqRef.current;
    const dayStart = date;
    const dayEnd = endOfLocalDayExclusive(date, Intl.DateTimeFormat().resolvedOptions().timeZone);
    try {
      const [summaryResult, page, categoryList] = await Promise.all([
        // 요약 상세 + 진행률 한 줄(F-21) — 동일 호출 1건 공유, 별도 집계 없음(P-47).
        dashboard.getSummary(date),
        schedules.findInRange(dayStart, dayEnd, undefined, 'startAt', DASHBOARD_LIST_LIMIT, null),
        // F-10 §7.3: 리스트 유형 배지 소스. 요약/목록과 병렬 조회(logic §7.3).
        categories.list(),
      ]);
      if (!isFreshLoadSequence(seq, loadSeqRef.current)) return; // E-20-4: stale 폐기
      setItems(page.items);
      setSummary(summaryResult);
      setCategoriesById(new Map(categoryList.map((c) => [c.id, c])));
      setLoadedDate(date);
      setLoadError(false);
      setDashboard({
        total: summaryResult.total,
        done: summaryResult.done,
        notDone: summaryResult.notDone,
        completionRate: summaryResult.completionRate,
        nextScheduleId: summaryResult.nextScheduleId,
        empty: summaryResult.empty,
      });
    } catch {
      // 로드 실패 → 마지막 캐시 유지 + 재시도 UI (E-02-2, E-20-2, E-21-2, E-10-6, E-17-7)
      if (!isFreshLoadSequence(seq, loadSeqRef.current)) return;
      setLoadError(true);
    } finally {
      if (isFreshLoadSequence(seq, loadSeqRef.current)) setInitialLoading(false);
    }
  }, [dashboard, schedules, categories, referenceDate, setDashboard]);

  const retry = useCallback(() => {
    setInitialLoading(true);
    setLoadError(false);
    void load();
  }, [load]);

  /** 자정 롤오버 재평가(P-46). 기준 날짜가 이동하면 true(→ load 는 useEffect 가 처리). */
  const runRollover = useCallback((): boolean => {
    const r = resolveMidnightRollover({
      referenceDate,
      prevTodayStart: prevTodayStartRef.current,
      newTodayStart: resolveTodayStart(clock.now(), tz),
    });
    prevTodayStartRef.current = r.nextPrevTodayStart;
    if (r.changed) selectDate(r.nextReferenceDate);
    return r.changed;
  }, [referenceDate, clock, tz, selectDate]);

  /** "오늘로" 복귀 / 탭 이탈 리셋(D-12, P-50, P-53, AC-58). 검색창 접힘 + 검색어도 초기화한다. */
  const resetDashboardView = useCallback(() => {
    const t = resolveTodayStart(clock.now(), tz);
    selectDate(t);
    setStatus('all');
    setSearchExpanded(false); // P-53 — 검색창 접힘 (E-22-7)
    setInlineQuery('');
    setDebouncedQuery('');
    prevTodayStartRef.current = t;
  }, [clock, tz, selectDate]);

  /** F-22: 검색 아이콘 토글(D-18(a)). 접힘으로 전환 시 검색어를 비워 필터를 해제한다(E-22-6). */
  const toggleSearch = useCallback(() => {
    setSearchExpanded((exp) => {
      const r = resolveSearchToggle(exp);
      if (r.clearQuery) setInlineQuery('');
      return r.searchExpanded;
    });
  }, []);

  /** F-25(v1.9, E-25-4): 저장 실패 시 이전 값으로 롤백. */
  const toggleHideCompleted = useCallback(async () => {
    const next = !hideCompleted;
    setHideCompleted(next);
    try {
      await settings.set(SETTING_KEYS.hideCompletedSchedules, JSON.stringify(next));
    } catch {
      setHideCompleted(!next); // 롤백
    }
  }, [hideCompleted, settings]);

  // 최초 + referenceDate 변경 시 재조회. AppState 'active' 에서 자정 롤오버 재평가(AC-16/AC-59).
  useEffect(() => {
    setInitialLoading(true);
    void load();
    const sub = AppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      if (!runRollover()) void load(); // 날짜 이동이면 이 effect 재실행이 재조회를 담당
    });
    return () => sub.remove();
  }, [load, runRollover]);

  // 다른 화면(추가/수정·완료 토글·삭제)이 무효화하면 포커스 복귀 시 재조회 (logic §16.3).
  useFocusEffect(
    useCallback(() => {
      const rawSaved = route.params?.savedSchedule;
      if (rawSaved !== undefined && rawSaved !== consumedSavedRef.current) {
        consumedSavedRef.current = rawSaved;
        tabNavigation.setParams({ savedSchedule: undefined });
        const saved = parseSavedSchedule(rawSaved);
        if (saved) {
          const next = savedDashboardView(saved, tz);
          activeDateRef.current = next.referenceDate;
          ++loadSeqRef.current; // invalidate outstanding responses before changing the day
          setStatus('all');
          setReferenceDate(next.referenceDate);
          setInlineQuery(next.inlineQuery);
          setDebouncedQuery(next.debouncedQuery);
          setSearchExpanded(next.searchExpanded);
          prevTodayStartRef.current = resolveTodayStart(clock.now(), tz);
          clearStale('list');
          clearStale('dashboard');
          setInitialLoading(true);
          void load(next.referenceDate);
          if (saved.done) {
            void settings.get(SETTING_KEYS.hideCompletedSchedules).then((raw) => {
              if (parseHideCompleted(raw)) Alert.alert('저장되었습니다', '완료된 일정 숨기기가 켜져 있습니다.');
            }).catch(() => undefined);
          }
          return;
        }
      }
      if (runRollover()) return; // 자정 경과로 오늘이 이동 → load 는 useEffect 가 처리
      const st = useShellStore.getState().stale;
      if (st.list || st.dashboard) {
        clearStale('list');
        clearStale('dashboard');
        void load();
      }
    }, [load, clearStale, runRollover, route.params?.savedSchedule, tabNavigation, clock, tz, settings]),
  );

  // RECUR-01 후속(logic §18.3/§16.4): 콜드 스타트 부트스트랩 완료(reminderScheduler.sync +
  // recurrenceScheduler.sync)가 이 화면이 이미 마운트·포커스된 상태에서 뒤늦게 무효화를 일으킬 수 있다.
  // useFocusEffect 는 포커스 "복귀" 시점에만 stale 을 검사하므로, 포커스가 유지되는 동안 발생하는
  // 무효화는 별도 라이브 구독으로 즉시 감지해야 한다. 비포커스 상태는 위 useFocusEffect 경로가 처리하므로
  // 여기서는 navigation.isFocused() 로 "현재 포커스됨"일 때만 반응한다(cleanup 으로 구독 해제).
  useEffect(() => {
    const unsubscribe = useShellStore.subscribe((state, prev) => {
      if (!navigation.isFocused()) return;
      const becameStale =
        (state.stale.dashboard && !prev.stale.dashboard) ||
        (state.stale.list && !prev.stale.list);
      if (!becameStale) return;
      clearStale('list');
      clearStale('dashboard');
      void load();
    });
    return unsubscribe;
  }, [navigation, clearStale, load]);

  // D-12: 형제 탭으로 전환(대시보드 탭 blur) 시 기준 날짜·검색 상태를 리셋한다.
  // 탭 전환과 스택 화면 진입은 부모 스택의 포커스 라우트로 구분한다.
  useEffect(() => {
    const unsub = navigation.addListener('blur', () => {
      const parentState = navigation.getParent()?.getState();
      const focusedStackRoute =
        parentState && typeof parentState.index === 'number'
          ? parentState.routes[parentState.index]?.name
          : undefined;
      if (
        focusedStackRoute === STACK_ROUTES.ScheduleDetail ||
        focusedStackRoute === STACK_ROUTES.ScheduleEditor ||
        focusedStackRoute === STACK_ROUTES.NotificationHistory
      ) {
        return;
      }
      resetDashboardView();
    });
    return unsub;
  }, [navigation, resetDashboardView]);

  /**
   * F-26/D-29(a) + 구 OI-19 통일(v1.9, logic §7.6): 기준 날짜가 오늘이 아니면
   * `combineDateWithTimeOfDay(기준 날짜 자정, 현재 시각, tz)` 를 `presetStartAt` 로 전달한다.
   * 오늘이면 프리필 없이(`{}`) 기존 기본 동작(다음 정시)을 그대로 따른다.
   */
  const goAddSchedule = useCallback(() => {
    navigation.navigate(
      STACK_ROUTES.ScheduleEditor,
      referenceDate === todayStartValue
        ? {}
        : { presetStartAt: combineDateWithTimeOfDay(referenceDate, clock.now(), tz) },
    );
  }, [navigation, referenceDate, todayStartValue, clock, tz]);

  // 표시 파이프라인(고정 순서, §7.4/§7.5): 검색 필터 → 숨기기 필터 → 완료 시 하단 이동 정렬.
  const searched = useMemo(
    () => filterByInlineQuery(items, debouncedQuery),
    [items, debouncedQuery],
  );
  const hideFiltered = useMemo(
    () => filterHideCompleted(searched, hideCompleted),
    [searched, hideCompleted],
  );
  const statusItems = useMemo(
    () => status === 'all' ? hideFiltered : hideFiltered.filter((item) => item.isDone === (status === 'done')),
    [hideFiltered, status],
  );
  const loaded = loadedDate === referenceDate;
  const daySummary = loaded ? summary : null;
  const visible = useMemo(() => loaded ? applyCompletionOrder(statusItems) : [], [loaded, statusItems]);
  const emptyState = dashboardListEmptyState(items.length, hideFiltered.length, debouncedQuery, hideCompleted);
  const filters: Array<{ key: StatusFilter; label: string; count: number | undefined }> = [
    { key: 'all', label: '전체', count: daySummary?.total },
    { key: 'pending', label: '진행 중', count: daySummary?.notDone },
    { key: 'done', label: '완료', count: daySummary?.done },
  ];

  const toggle = async (s: Schedule) => {
    try {
      await schedules.toggleDone(s.id, !s.isDone);
      setItems((prev) => prev.map((x) => (x.id === s.id ? { ...x, isDone: !x.isDone } : x)));
      invalidate('list', 'dashboard');
      void load(); // 진행률 한 줄·완료율 즉시 갱신 (AC-44 / AC-60). visible 은 파생이라 검색어·숨기기·정렬 자동 재적용
    } catch {
      // 실패 시 상태 유지, 사용자에게 토스트 (E-05-2)
    }
  };

  const removeOne = async (s: Schedule) => {
    try {
      await schedules.softDelete(s.id);
      setItems((prev) => prev.filter((x) => x.id !== s.id));
      invalidate('list', 'dashboard', 'search');
      void load();
    } catch {
      Alert.alert('삭제 실패', '잠시 후 다시 시도해 주세요.');
    }
  };

  const removeFollowing = async (s: Schedule) => {
    try {
      await schedules.deleteRecurrenceFollowing(s.id);
      invalidate('list', 'dashboard', 'search');
      void load();
    } catch {
      Alert.alert('삭제 실패', '잠시 후 다시 시도해 주세요.');
    }
  };

  /** F-24(v1.9, §18.6): 반복 회차면 3-옵션(취소/이 일정만 삭제/이후 모두 삭제), 아니면 기존 2-옵션. */
  const confirmDelete = (s: Schedule) => {
    if (s.recurrenceParentId === null) {
      Alert.alert('일정 삭제', `"${s.title}" 을(를) 삭제할까요?`, [
        { text: '취소', style: 'cancel' },
        { text: '삭제', style: 'destructive', onPress: () => void removeOne(s) },
      ]);
      return;
    }
    Alert.alert('반복 일정 삭제', `"${s.title}" — 이 반복 일정을 어떻게 삭제할까요?`, [
      { text: '취소', style: 'cancel' },
      { text: '이 일정만 삭제', style: 'destructive', onPress: () => void removeOne(s) },
      { text: '이후 모두 삭제', style: 'destructive', onPress: () => void removeFollowing(s) },
    ]);
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={mobileStyles.screen}>
      <FlatList
        contentContainerStyle={[mobileStyles.content, styles.content]}
        keyboardShouldPersistTaps="handled"
        data={visible}
        keyExtractor={(item) => String(item.id)}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={colors.muted} onRefresh={async () => {
          setRefreshing(true);
          await load();
          setRefreshing(false);
        }} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <BrandHeader>
              <IconButton icon="search" label={searchExpanded ? '일정 검색 닫기' : '일정 검색 열기'}
                expanded={searchExpanded} onPress={toggleSearch} />
              <IconButton icon="bell" label="최근 알림"
                onPress={() => navigation.navigate(STACK_ROUTES.NotificationHistory)} />
            </BrandHeader>
            <View>
              <Text style={mobileStyles.body}>{week.find((day) => day.date === referenceDate)?.label}</Text>
              <Text accessibilityRole="header" style={mobileStyles.title}>{isToday ? '오늘은 뭐 할까요?' : '이날의 할 일'}</Text>
            </View>
            <ProgressLine
              total={daySummary?.total ?? null}
              done={daySummary?.done ?? 0}
              isFuture={isFuture}
              title={isToday ? '오늘의 할 일' : '이날의 할 일'}
              testID="dashboard-progress-line"
            />
            <View style={[mobileStyles.card, styles.week]}>
              <IconButton icon="left" label="전날" onPress={() => selectDate(stepReferenceDate(referenceDate, -1, tz))} />
              {week.map(({ date, name, day, label }) => {
                const selected = date === referenceDate;
                return (
                  <Pressable key={date} accessibilityRole="button" accessibilityLabel={label}
                    accessibilityState={{ selected }} onPress={() => selectDate(date)} style={styles.weekDay}>
                    <Text style={mobileStyles.muted}>{name}</Text>
                    <Text style={[styles.weekNumber, selected && styles.selected]}>{day}</Text>
                  </Pressable>
                );
              })}
              <IconButton icon="right" label="다음날" onPress={() => selectDate(stepReferenceDate(referenceDate, 1, tz))} />
            </View>
            {searchExpanded && (
              <View style={styles.searchRow}>
                <TextInput value={inlineQuery} onChangeText={setInlineQuery}
                  placeholder="이 날짜의 일정 검색" placeholderTextColor={colors.muted}
                  accessibilityLabel="이 날짜의 일정 검색" style={[mobileStyles.input, styles.searchInput]} />
                {inlineQuery.length > 0 && (
                  <Pressable onPress={() => setInlineQuery('')} accessibilityRole="button" style={styles.textAction}>
                    <Text style={mobileStyles.label}>지우기</Text>
                  </Pressable>
                )}
              </View>
            )}
            <View style={styles.controls}>
              {!isToday && (
                <Pressable onPress={resetDashboardView} accessibilityRole="button" style={styles.textAction}>
                  <Text style={mobileStyles.label}>오늘로</Text>
                </Pressable>
              )}
              <Text style={mobileStyles.muted}>완료된 일정 숨기기</Text>
              <Switch value={hideCompleted} onValueChange={() => void toggleHideCompleted()}
                accessibilityLabel="완료된 일정 숨기기" trackColor={{ true: colors.peach }} />
            </View>
            <View style={[mobileStyles.card, styles.filters]}>
              {filters.map(({ key, label, count }) => (
                <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: status === key }}
                  onPress={() => setStatus(key)} style={[styles.filter, status === key && styles.selected]}>
                  <Text style={status === key ? mobileStyles.label : mobileStyles.body}>
                    {label}{count === undefined ? '' : ` ${count}`}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <SwipeableRow
            onEdit={() => navigation.navigate(STACK_ROUTES.ScheduleEditor, { scheduleId: item.id })}
            onDelete={() => confirmDelete(item)}
          >
            <ScheduleCard schedule={item} category={categoriesById.get(item.categoryId)} onToggle={() => void toggle(item)}
              onOpen={() => navigation.navigate(STACK_ROUTES.ScheduleDetail, { scheduleId: item.id })} />
          </SwipeableRow>
        )}
        ListEmptyComponent={
          !loaded || loadError || initialLoading ? null : (
            <View style={[mobileStyles.card, styles.empty]}>
              {(status === 'done' && hideCompleted) || emptyState === 'all-hidden' ? (
                <>
                  <Text style={mobileStyles.muted}>{DASHBOARD_ALL_HIDDEN_TEXT}</Text>
                  <Pressable onPress={() => void toggleHideCompleted()} accessibilityRole="button" style={styles.textAction}>
                    <Text style={mobileStyles.label}>숨기기 해제</Text>
                  </Pressable>
                </>
              ) : emptyState === 'no-schedules' ? (
                <>
                  <Text style={mobileStyles.muted}>{isToday ? DASHBOARD_EMPTY_TEXT : '선택한 날짜에 일정이 없습니다'}</Text>
                  <Pressable onPress={goAddSchedule} accessibilityRole="button" style={styles.textAction}>
                    <Text style={mobileStyles.label}>일정 추가</Text>
                  </Pressable>
                </>
              ) : emptyState === 'no-search-results' ? (
                <>
                  <Text style={mobileStyles.muted}>
                    {isToday ? DASHBOARD_SEARCH_EMPTY_TEXT : '선택한 날짜에 검색어와 일치하는 일정이 없습니다'}
                  </Text>
                  <Pressable onPress={() => { setInlineQuery(''); setDebouncedQuery(''); }} accessibilityRole="button" style={styles.textAction}>
                    <Text style={mobileStyles.label}>검색어 지우기</Text>
                  </Pressable>
                </>
              ) : <Text style={mobileStyles.muted}>이 상태의 일정이 없어요.</Text>}
            </View>
          )
        }
        ListFooterComponent={
          <View style={styles.loading}>
            <BrandLoadingIndicator variant="inline" loading={initialLoading}
              endReason={loadError ? 'error' : 'success'} onRetry={retry} testID="dashboard-loading" />
            {loadError && (
              <Pressable onPress={retry} accessibilityRole="button" style={styles.textAction}>
                <Text style={mobileStyles.label}>일정을 불러오지 못했어요 · 다시 시도</Text>
              </Pressable>
            )}
          </View>
        }
      />
      <AddScheduleButton onPress={goAddSchedule} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: 83, gap: 0 },
  header: { gap: 10, marginBottom: 10 },
  week: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4 },
  weekDay: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 2 },
  weekNumber: { color: colors.ink, fontSize: 15, fontWeight: '600', borderRadius: 8, overflow: 'hidden', paddingHorizontal: 3, paddingVertical: 4, textAlign: 'center', minWidth: 26 },
  selected: { backgroundColor: colors.peach },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInput: { flex: 1 },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8, minHeight: 38 },
  filters: { flexDirection: 'row', padding: 2 },
  filter: { flex: 1, borderRadius: 13, paddingVertical: 7, paddingHorizontal: 5, minHeight: 37, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', padding: 14, gap: 3 },
  textAction: { paddingHorizontal: 10, paddingVertical: 7, minHeight: 34, justifyContent: 'center' },
  loading: { alignItems: 'center' },
});
