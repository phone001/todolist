import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Category, Schedule } from '../../core/domain/types.ts';
import { CATEGORY_COLOR_FALLBACK } from '../../core/domain/categoryColor.ts';

export const colors = {
  background: '#fbf7f2',
  surface: '#fffaf6',
  field: '#f6eee8',
  border: '#e8dcd2',
  ink: '#382318',
  muted: '#75594a',
  peach: '#d6a27a',
  tint: '#f4e4d5',
  danger: '#983c32',
};

const iconPaths = {
  todo: 'M9 12l2 2 4-5M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z',
  calendar: 'M7 2v4m10-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  chart: 'M3 12h4v9H3zM10 7h4v14h-4zM17 3h4v18h-4z',
  settings: 'm9 3-.7 2.5-2 .9-2.4-.7-2 3.3 1.8 1.9v2.2l-1.8 1.9 2 3.3 2.4-.7 2 .9L9 21h4l.7-2.5 2-.9 2.4.7 2-3.3-1.8-1.9v-2.2l1.8-1.9-2-3.3-2.4.7-2-.9L13 3H9Zm5 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  search: 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z',
  bell: 'M5 9a7 7 0 0 1 14 0c0 5 1 6 2 8H3c1-2 2-3 2-8Zm5 11a2 2 0 0 0 4 0',
  left: 'm15 5-7 7 7 7',
  right: 'm9 5 7 7-7 7',
  plus: 'M12 4v16M4 12h16',
  check: 'm5 12 4 4 10-9',
  clock: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
  screen: 'M3 4h18v13H3zM8 21h8m-4-4v4',
  edit: 'm4 16 11-11 4 4L8 20H4v-4ZM13 7l4 4',
  repeat: 'M3 9h16l-4-4m6 10H5l4 4',
  flag: 'M4 21V4c6-4 10 4 16 0v11c-6 4-10-4-16 0',
  play: 'M10 8l6 4-6 4ZM21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
};

export type IconName = keyof typeof iconPaths;

export function Icon({ name, size = 22, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={iconPaths[name]} fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function BrandMark({ size = 34 }: { size?: number }) {
  return (
    <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.tint }}
    >
      <Image source={require('../../assets/icons/logo.png')}
        style={{ position: 'absolute', width: size * 1.32, height: size * 1.32, left: size * -0.16, top: size * -0.04 }}
      />
    </View>
  );
}

export function IconButton({ icon, label, onPress, expanded }: {
  icon: IconName;
  label: string;
  onPress: () => void;
  expanded?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }}
      onPress={onPress} style={({ pressed }) => [styles.iconButton, pressed && { backgroundColor: colors.tint }]}>
      <Icon name={icon} />
    </Pressable>
  );
}

export function BrandHeader({ title = '오늘 뭐해?', children }: { title?: string; children?: React.ReactNode }) {
  return (
    <View style={styles.brandHeader}>
      <BrandMark />
      <Text accessibilityRole="header" style={styles.headerTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function AddScheduleButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="일정 추가" style={styles.fab}>
      <Icon name="plus" size={28} />
    </Pressable>
  );
}

export function ScheduleCard({ schedule, category, onToggle, onOpen }: {
  schedule: Schedule;
  category?: Category;
  onToggle: () => void;
  onOpen: () => void;
}) {
  const time = new Date(schedule.startAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const name = category?.name ?? '기타';
  const priority = schedule.priority === 'HIGH' ? '높음' : schedule.priority === 'LOW' ? '낮음' : '보통';
  return (
    <View style={[mobileStyles.card, styles.schedule]}>
      <Pressable accessibilityRole="checkbox" accessibilityLabel={`${schedule.title} 완료`}
        accessibilityState={{ checked: schedule.isDone }} onPress={onToggle} style={styles.iconButton}>
        <View style={[styles.checkbox, schedule.isDone && styles.checked]}>
          {schedule.isDone && <Icon name="check" size={17} />}
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`${schedule.title}, ${time}, ${name}, 우선순위 ${priority}`}
        onPress={onOpen} style={styles.scheduleBody}>
        <View style={styles.scheduleTitle}>
          <Text style={mobileStyles.label}>{schedule.title}</Text>
          <View style={styles.time}><Icon name="clock" size={13} color={colors.muted} /><Text style={mobileStyles.muted}>{time}</Text></View>
        </View>
        <View style={styles.badges}>
          <View style={styles.badge}>
            <View style={[styles.dot, { backgroundColor: category?.color ?? CATEGORY_COLOR_FALLBACK }]} />
            <Text style={[mobileStyles.muted, styles.badgeLabel]}>{name}</Text>
          </View>
          {schedule.priority !== 'NORMAL' && (
            <Text style={[styles.priority, schedule.priority === 'HIGH' && { color: colors.danger }]}>{priority}</Text>
          )}
        </View>
      </Pressable>
    </View>
  );
}

export const mobileStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 14, paddingTop: 8, paddingBottom: 24, gap: 12 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 15 },
  title: { color: colors.ink, fontWeight: '800', fontSize: 29 },
  label: { color: colors.ink, fontWeight: '700', fontSize: 15 },
  body: { color: colors.ink, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 13 },
  action: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, backgroundColor: colors.peach, justifyContent: 'center', alignItems: 'center' },
  actionText: { color: colors.ink, textAlign: 'center', fontSize: 17, fontWeight: '800' },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.field, color: colors.ink },
  notice: { borderRadius: 15, backgroundColor: colors.tint, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
});

const styles = StyleSheet.create({
  brandHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  headerTitle: { flex: 1, fontSize: 21, fontWeight: '900', color: colors.ink },
  iconButton: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  fab: { position: 'absolute', bottom: 13, right: 17, width: 55, height: 55, backgroundColor: colors.peach, borderRadius: 28, alignItems: 'center', justifyContent: 'center', elevation: 4, shadowColor: colors.ink, shadowOpacity: 0.2, shadowRadius: 5, shadowOffset: { width: 0, height: 3 } },
  schedule: { flexDirection: 'row', alignItems: 'center', paddingLeft: 3, marginBottom: 6 },
  checkbox: { width: 23, height: 23, borderRadius: 12, borderWidth: 1.5, borderColor: colors.muted, justifyContent: 'center', alignItems: 'center' },
  checked: { backgroundColor: colors.peach, borderColor: colors.peach },
  scheduleBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingRight: 10, minHeight: 49 },
  scheduleTitle: { flex: 1, gap: 2 },
  time: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  badges: { maxWidth: '40%', alignItems: 'flex-end', gap: 3 },
  badge: { flexDirection: 'row', backgroundColor: colors.tint, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 10, alignItems: 'center', gap: 4 },
  badgeLabel: { flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  priority: { color: colors.muted, fontSize: 11, fontWeight: '700' },
});
