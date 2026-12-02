import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useServices } from '../bootstrap/AppContext.tsx';
import { BrandMark, colors, Icon, IconButton, mobileStyles, type IconName } from '../components/mobileDesign.tsx';
import { useShellStore } from '../state/stores.native.ts';
import { CATEGORY_COLOR_FALLBACK } from '../../core/domain/categoryColor.ts';
import { REMINDER_OFFSET_PRESETS } from '../../core/domain/reminders.ts';
import type { Category, Priority, RecurrenceRule, Schedule } from '../../core/domain/types.ts';
import { STACK_ROUTES, type RootStackParamList } from '../navigation/routes.ts';

type Props = NativeStackScreenProps<RootStackParamList, 'ScheduleDetail'>;
type DetailState =
  | { status: 'loading' | 'missing' | 'error' }
  | { status: 'ready'; item: Schedule; category?: Category; offsets: number[]; rule: RecurrenceRule | null };

const PRIORITY_LABEL: Record<Priority, string> = { LOW: '낮음', NORMAL: '보통', HIGH: '높음' };
const REPEAT_LABEL: Record<RecurrenceRule, string> = { DAILY: '매일', WEEKLY: '매주', MONTHLY: '매월', YEARLY: '매년' };
const detailDate = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' });
const detailTime = new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: '2-digit', hour12: true });

function DateValue({ timestamp, allDay }: { timestamp: number; allDay: boolean }) {
  return (
    <View style={styles.value}>
      <Text style={mobileStyles.body}>{detailDate.format(timestamp)}</Text>
      <Text style={mobileStyles.muted}>{allDay ? '하루 종일' : detailTime.format(timestamp)}</Text>
    </View>
  );
}

function DetailRow({ icon, label, children }: { icon: IconName; label: string; children: React.ReactNode }) {
  return (
    <View style={styles.detailRow}>
      <View style={styles.rowLabel}>
        <Icon name={icon} size={19} />
        <Text style={[mobileStyles.label, styles.wrap]}>{label}</Text>
      </View>
      <View style={styles.value}>{children}</View>
    </View>
  );
}

export function ScheduleDetailScreen({ route, navigation }: Props) {
  const { schedules, categories } = useServices();
  const invalidate = useShellStore((state) => state.invalidate);
  const { scheduleId } = route.params;
  const [detail, setDetail] = useState<DetailState>({ status: 'loading' });
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const pendingChange = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setDetail({ status: 'loading' });
      setActionError(null);
      async function load() {
        try {
          const item = await schedules.getById(scheduleId);
          if (!active) return;
          if (!item || item.recurrenceRule !== null) {
            setDetail({ status: 'missing' });
            return;
          }
          const [categoryList, offsets, parent] = await Promise.all([
            categories.list(),
            schedules.getReminderOffsets(scheduleId),
            item.recurrenceParentId === null
              ? null
              : schedules.getById(item.recurrenceParentId).catch(() => null),
          ]);
          if (active) {
            setDetail({
              status: 'ready',
              item,
              category: categoryList.find((category) => category.id === item.categoryId),
              offsets,
              rule: item.recurrenceRule ?? parent?.recurrenceRule ?? null,
            });
          }
        } catch {
          if (active) setDetail({ status: 'error' });
        }
      }
      void load();
      return () => { active = false; };
    }, [schedules, categories, scheduleId, retry]),
  );

  async function changeSchedule(action: () => Promise<void>) {
    if (pendingChange.current || !navigation.isFocused()) return;
    pendingChange.current = true;
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch {
      setActionError('일정을 변경하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      pendingChange.current = false;
      setBusy(false);
    }
  }

  function confirmDelete(item: Schedule) {
    if (pendingChange.current) return;
    const deleteSchedule = (following: boolean) => void changeSchedule(async () => {
      if (following) await schedules.deleteRecurrenceFollowing(item.id);
      else await schedules.softDelete(item.id);
      invalidate('list', 'dashboard', 'search');
      if (navigation.isFocused()) navigation.goBack();
    });

    const cancel = { text: '취소', style: 'cancel' } as const;
    if (item.recurrenceParentId === null) {
      Alert.alert('일정 삭제', `"${item.title}" 을(를) 삭제할까요?`, [
        cancel, { text: '삭제', style: 'destructive', onPress: () => deleteSchedule(false) },
      ]);
    } else {
      Alert.alert('반복 일정 삭제', `"${item.title}" — 이 반복 일정을 어떻게 삭제할까요?`, [
        cancel,
        { text: '이 일정만 삭제', style: 'destructive', onPress: () => deleteSchedule(false) },
        { text: '이후 모두 삭제', style: 'destructive', onPress: () => deleteSchedule(true) },
      ]);
    }
  }

  function renderDetail() {
    if (detail.status !== 'ready') {
      const message = detail.status === 'loading'
        ? '불러오는 중…'
        : detail.status === 'missing' ? '일정을 찾을 수 없습니다' : '일정을 불러오지 못했습니다.';
      return (
        <>
          <Text accessibilityLiveRegion="polite" style={mobileStyles.body}>{message}</Text>
          {detail.status === 'error' && (
            <Pressable accessibilityRole="button" onPress={() => setRetry((count) => count + 1)} style={mobileStyles.action}>
              <Text style={mobileStyles.actionText}>다시 시도</Text>
            </Pressable>
          )}
        </>
      );
    }
    const { item, category, offsets, rule } = detail;
    const categoryName = category?.name ?? '기타';
    const priority = PRIORITY_LABEL[item.priority];
    const repeatLabel = rule ? REPEAT_LABEL[rule] : item.recurrenceParentId === null ? '반복 안 함' : '반복됨';
    const reminderLabels = offsets.map((offset) =>
      REMINDER_OFFSET_PRESETS.find((preset) => preset.minutes === offset)?.label ?? `${offset}분 전`,
    );
    const startDate = detailDate.format(item.startAt);
    const startDay = startDate === detailDate.format(Date.now()) ? '오늘' : startDate;
    const startNotice = item.isAllDay
      ? `${startDay} 하루 종일`
      : `${startDay} ${detailTime.format(item.startAt)}에 시작해요`;

    return (
      <>
        <View style={styles.hero}>
          <View style={styles.chips}>
            <View style={styles.chip}>
              <Text style={styles.chipText}>{item.isDone ? '완료' : '진행 중'}</Text>
            </View>
            <View style={styles.chip}>
              <Text style={styles.chipText}>{categoryName}</Text>
            </View>
            <View style={[styles.chip, item.priority === 'HIGH' && styles.highChip]}>
              <Text style={[styles.chipText, item.priority === 'HIGH' && styles.highText]}>{priority}</Text>
            </View>
          </View>
          <View style={styles.heroTitle}>
            <View style={styles.titleText}>
              <Text accessibilityRole="header" style={[mobileStyles.title, item.isDone && mobileStyles.completedTitle]}>{item.title}</Text>
              <Text style={mobileStyles.muted}>{startNotice}</Text>
            </View>
            <BrandMark size={70} />
          </View>
        </View>

        <View style={[mobileStyles.card, styles.card]}>
          <DetailRow icon="calendar" label="시작일시">
            <DateValue timestamp={item.startAt} allDay={item.isAllDay} />
          </DetailRow>
          {item.endAt !== null && (
            <DetailRow icon="calendar" label="종료일시">
              <DateValue timestamp={item.endAt} allDay={item.isAllDay} />
            </DetailRow>
          )}
          <DetailRow icon="flag" label="중요도">
            <Text style={mobileStyles.body}>{priority}</Text>
          </DetailRow>
          <DetailRow icon="layers" label="유형">
            <View style={styles.typeValue}>
              <View style={[styles.dot, { backgroundColor: category?.color ?? CATEGORY_COLOR_FALLBACK }]} />
              <Text style={[mobileStyles.body, styles.wrap]}>{categoryName}</Text>
            </View>
          </DetailRow>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionTitle}>
            <Icon name="bell" />
            <Text accessibilityRole="header" style={styles.heading}>알림 및 반복</Text>
          </View>
          <View style={[mobileStyles.card, styles.card]}>
            <DetailRow icon="bell" label="알림">
              <Text style={styles.alignedValue}>{item.notifyAtStart || offsets.length > 0 ? '켜짐' : '없음'}</Text>
            </DetailRow>
            <DetailRow icon="clock" label="사전알림">
              <Text style={styles.alignedValue}>{reminderLabels.length ? reminderLabels.join(', ') : '없음'}</Text>
            </DetailRow>
            <DetailRow icon="play" label="시작알림">
              <Text style={styles.alignedValue}>{item.notifyAtStart ? '켜짐' : '꺼짐'}</Text>
            </DetailRow>
            <DetailRow icon="repeat" label="반복">
              <Text style={styles.alignedValue}>{repeatLabel}</Text>
            </DetailRow>
          </View>
        </View>

        {Boolean(item.memo?.trim()) && (
          <View style={[mobileStyles.card, styles.memo]}>
            <Text accessibilityRole="header" style={mobileStyles.label}>내용</Text>
            <Text style={mobileStyles.body}>{item.memo}</Text>
          </View>
        )}

        <View style={[mobileStyles.notice, styles.notice]}>
          <Icon name="check" />
          <Text style={[mobileStyles.label, styles.wrap]}>내 속도로, 오늘도 하나씩.</Text>
        </View>

        {actionError && <Text accessibilityRole="alert" style={styles.error}>{actionError}</Text>}
        <View style={[styles.actions, busy && styles.disabled]}>
          <Pressable accessibilityRole="button" disabled={busy} style={[mobileStyles.action, styles.edit]}
            onPress={() => {
              if (!pendingChange.current) navigation.navigate(STACK_ROUTES.ScheduleEditor, { scheduleId: item.id });
            }}>
            <Icon name="edit" size={19} />
            <Text style={[mobileStyles.actionText, styles.wrap]}>수정</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={busy} style={[mobileStyles.action, styles.complete]}
            onPress={() => void changeSchedule(async () => {
              const updated = await schedules.toggleDone(item.id, !item.isDone);
              invalidate('list', 'dashboard');
              setDetail((current) => current.status === 'ready' && current.item.id === updated.id
                ? { ...current, item: updated } : current);
            })}>
            <Icon name="check" size={19} />
            <Text style={[mobileStyles.actionText, styles.wrap]}>{item.isDone ? '미완료로 변경' : '완료하기'}</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          style={[mobileStyles.action, styles.edit, busy && styles.disabled]}
          onPress={() => void changeSchedule(async () => {
            const updated = await schedules.postponeOneDay(item.id, item.updatedAt);
            invalidate('list', 'dashboard', 'search');
            setDetail((current) => current.status === 'ready' && current.item.id === updated.id
              ? { ...current, item: updated } : current);
          })}>
          <Icon name="calendar" size={19} />
          <Text style={mobileStyles.actionText}>하루 미루기</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => confirmDelete(item)}
          style={[styles.delete, busy && styles.disabled]}>
          <Text style={styles.deleteText}>일정 삭제</Text>
        </Pressable>
      </>
    );
  }

  return (
    <SafeAreaView style={mobileStyles.screen}>
      <View style={styles.header}>
        <IconButton icon="left" label="뒤로" onPress={() => navigation.goBack()} />
        <Text accessible accessibilityRole="header" style={styles.headerTitle}>일정 상세</Text>
      </View>
      <ScrollView contentContainerStyle={mobileStyles.content}>{renderDetail()}</ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingRight: 54 },
  headerTitle: { flex: 1, textAlign: 'center', color: colors.ink, fontSize: 21, fontWeight: '800' },
  hero: { gap: 10, paddingHorizontal: 5, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    maxWidth: '100%', backgroundColor: colors.tint, borderRadius: 99, paddingHorizontal: 12,
    paddingVertical: 5, borderWidth: 1, borderColor: 'transparent',
  },
  chipText: { color: colors.ink, fontWeight: '700' },
  highChip: { borderColor: colors.danger },
  highText: { color: colors.danger },
  heroTitle: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleText: { flex: 1, gap: 4 },
  card: { paddingHorizontal: 12, overflow: 'hidden' },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, minHeight: 43, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
  rowLabel: { flexDirection: 'row', alignItems: 'center', flex: 1, gap: 8 },
  value: { flex: 1.3, gap: 2 },
  wrap: { flexShrink: 1 },
  typeValue: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  section: { gap: 7 },
  sectionTitle: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 4 },
  heading: { color: colors.ink, fontSize: 19, fontWeight: '800', flexShrink: 1 },
  alignedValue: { color: colors.ink, fontSize: 15, textAlign: 'right' },
  memo: { gap: 5, padding: 12 },
  notice: { justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: 9 },
  edit: { flex: 1, flexDirection: 'row', gap: 6, borderWidth: 1, borderColor: colors.muted, backgroundColor: colors.surface },
  complete: { flex: 1.7, flexDirection: 'row', gap: 6 },
  delete: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  deleteText: { color: colors.danger, fontWeight: '700', fontSize: 15, textDecorationLine: 'underline' },
  error: { color: colors.danger },
  disabled: { opacity: 0.6 },
});
