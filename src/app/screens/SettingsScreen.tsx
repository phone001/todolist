/**
 * 설정 — 알림 / 새 일정 기본값(중요도·유형) / 완료된 일정 숨기기 / 유형 관리
 * (F-13, P-10-1, D-02, F-06, F-12, F-25, AC-17/21/88/89).
 * 바인딩: SettingService.get/set, CategoryService.list.
 * v1.9(F-25/D-28(a)): 완료된 일정 숨기기(`dashboard.hideCompleted`)는 대시보드와 공유하는 단일 키 —
 *   이 화면과 대시보드가 각각 마운트/포커스 시 다시 읽으므로 별도 동기화 채널이 필요 없다(logic §7.5).
 * v1.23(F-27): "알림 사용" 토글 on/off 전환 직후 `RemotePushService.applyGlobalNotificationsToggle(v)`
 *   를 호출해 원격 푸시 공지 토픽 구독/해지를 함께 반영한다(§6 "전역 알림 토글과 원격 푸시 연동").
 *   이 호출은 서비스 내부에서 독립 try/catch 로 격리되어 실패해도 위 로컬 토글 저장 결과(이미 완료)를
 *   되돌리지 않는다(E-27-2/E-27-6).
 * 환경 제약: react / react-native 의존 → 파이프라인 미실행(정적 리뷰).
 */
import React, { useCallback, useRef, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BrandHeader, BrandMark, colors, Icon, mobileStyles, type IconName } from '../components/mobileDesign.tsx';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { lacksExactAlarmPermission, openExactAlarmSettings, openNotificationSettings } from '../adapters/notifications/openNotificationSettings.native.ts';
import { useServices } from '../bootstrap/AppContext.tsx';
import { SETTING_KEYS } from '../state/bindings.ts';
import { defaultScheduleCategoryOptions } from '../services/defaultScheduleCategory.ts';
import { STACK_ROUTES, type RootStackParamList } from '../navigation/routes.ts';
import type { Category, Priority } from '../../core/domain/types.ts';

type SettingsNavProp = NativeStackNavigationProp<RootStackParamList>;

const PRIORITY_OPTIONS: Array<{ value: Priority; label: string }> = [
  { value: 'LOW', label: '낮음' },
  { value: 'NORMAL', label: '보통' },
  { value: 'HIGH', label: '높음' },
];

function Section({ icon, title, children }: { icon: IconName; title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.heading}>
        <Icon name={icon} />
        <Text accessibilityRole="header" style={mobileStyles.label}>{title}</Text>
      </View>
      <View style={[mobileStyles.card, styles.group]}>{children}</View>
    </View>
  );
}

function SwitchRow({ label, detail, value, onChange, disabled }: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={disabled ? mobileStyles.muted : mobileStyles.label}>{label}</Text>
        {detail && <Text style={mobileStyles.muted}>{detail}</Text>}
      </View>
      <Switch accessibilityLabel={label} value={value} onValueChange={onChange}
        disabled={disabled} trackColor={{ true: colors.peach }} />
    </View>
  );
}

function SettingsLink({ label, detail, trailing, onPress }: {
  label: string;
  detail?: string;
  trailing?: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trailing ? `${label}, ${trailing}` : label}
      onPress={onPress} style={styles.row}>
      <View style={styles.rowText}>
        <Text style={mobileStyles.label}>{label}</Text>
        {detail && <Text style={mobileStyles.muted}>{detail}</Text>}
      </View>
      {trailing && <Text style={mobileStyles.muted}>{trailing}</Text>}
      <Icon name="right" size={17} />
    </Pressable>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', borderWidth: 1, borderColor: colors.border, borderRadius: 8, overflow: 'hidden' }}>
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{
              flex: 1,
              paddingVertical: 10,
              alignItems: 'center',
              backgroundColor: active ? colors.peach : colors.surface,
              borderLeftWidth: i === 0 ? 0 : 1,
              borderLeftColor: colors.border,
            }}
          >
            <Text style={{ color: colors.ink }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SettingsScreen() {
  const { settings, categories, remotePush, incompleteSummary, notificationPermission } = useServices();
  const navigation = useNavigation<SettingsNavProp>();

  const [notifEnabled, setNotifEnabled] = useState(true);
  const [showTitle, setShowTitle] = useState(true);
  const [summaryEnabled, setSummaryEnabled] = useState(false);
  const [notificationsReady, setNotificationsReady] = useState(false);
  const [savingNotifications, setSavingNotifications] = useState(false);
  const [exactAlarmBlocked, setExactAlarmBlocked] = useState(false);
  const [notificationPermissionStatus, setNotificationPermissionStatus] = useState(notificationPermission.getPermission());
  const notificationWrite = useRef(false);
  const [defaultPriority, setDefaultPriority] = useState<Priority>('NORMAL');
  const [defaultCategoryId, setDefaultCategoryId] = useState<number | null>(null);
  const [defaultCategoryReady, setDefaultCategoryReady] = useState(false);
  const [savingDefaultCategory, setSavingDefaultCategory] = useState(false);
  const defaultCategoryWrite = useRef(false);
  // F-25(v1.9, D-28(a)): 대시보드와 공유하는 완료된 일정 숨기기 토글. 기본 false.
  const [hideCompleted, setHideCompleted] = useState(false);
  const [cats, setCats] = useState<Category[]>([]);

  const parse = <T,>(raw: string | null, fallback: T): T => {
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const writeWasPending = defaultCategoryWrite.current;
      setDefaultCategoryReady(false);
      setNotificationsReady(false);
      let permissionGeneration = 0;
      const refreshPermissionStatus = () => {
        const generation = ++permissionGeneration;
        void Promise.all([notificationPermission.refresh(), lacksExactAlarmPermission()]).then(([status, alarmBlocked]) => {
          if (!active || generation !== permissionGeneration) return;
          setNotificationPermissionStatus(status);
          setExactAlarmBlocked(alarmBlocked);
        }).catch(() => undefined);
      };
      refreshPermissionStatus();
      const subscription = AppState.addEventListener('change', (state) => {
        if (state === 'active') refreshPermissionStatus();
      });
      void Promise.all([
        settings.get(SETTING_KEYS.notifEnabled),
        settings.get(SETTING_KEYS.notifShowTitle),
        settings.incompleteSummaryEnabled(),
        settings.get(SETTING_KEYS.scheduleDefaultPriority),
        settings.get(SETTING_KEYS.scheduleDefaultCategoryId),
        settings.get(SETTING_KEYS.hideCompletedSchedules),
        categories.list(),
      ]).then(([nEnabled, nTitle, nSummary, dPrio, dCat, hideDone, categoryList]) => {
        if (!active) return;
        setNotifEnabled(parse<boolean>(nEnabled, true));
        setShowTitle(parse<boolean>(nTitle, true));
        if (!notificationWrite.current) setSummaryEnabled(nSummary);
        setNotificationsReady(true);
        setDefaultPriority(parse<Priority>(dPrio, 'NORMAL'));
        if (!writeWasPending) setDefaultCategoryId(parse<number | null>(dCat, null));
        setHideCompleted(parse<boolean>(hideDone, false));
        setCats(categoryList);
        setDefaultCategoryReady(true);
      }).catch(() => {
        if (active) Alert.alert('설정 불러오기 실패', '다시 설정 화면을 열어주세요.');
      });
      return () => {
        active = false;
        subscription.remove();
      };
    }, [settings, categories, notificationPermission]),
  );

  const save = (key: string, value: unknown) => settings.set(key, JSON.stringify(value));

  const changeNotifications = async (kind: 'global' | 'summary', enabled: boolean) => {
    if (notificationWrite.current) return;
    notificationWrite.current = true;
    setSavingNotifications(true);
    try {
      if (kind === 'global') {
        await settings.setNotificationsEnabled(enabled);
        setNotifEnabled(enabled);
        void remotePush.applyGlobalNotificationsToggle(enabled);
      } else {
        await settings.setIncompleteSummaryEnabled(enabled);
        setSummaryEnabled(enabled);
      }
    } catch {
      Alert.alert('설정을 저장하지 못했습니다.', '다시 시도해 주세요.');
      notificationWrite.current = false;
      setSavingNotifications(false);
      return;
    }

    try {
      if (kind === 'summary' && enabled && notifEnabled) {
        const status = await notificationPermission.request();
        setNotificationPermissionStatus(status);
        if (status !== 'granted') {
          Alert.alert('기기 알림 권한이 필요해요', '기기 설정에서 알림을 허용하면 미완료 작업 알림을 받을 수 있어요.', [
            { text: '닫기', style: 'cancel' },
            { text: '설정 열기', onPress: openNotificationSettings },
          ]);
        } else {
          setExactAlarmBlocked(await lacksExactAlarmPermission());
        }
      }
    } catch {
      setNotificationPermissionStatus(notificationPermission.getPermission());
    } finally {
      await incompleteSummary.sync();
      notificationWrite.current = false;
      setSavingNotifications(false);
    }
  };

  const defaultOptions = defaultCategoryReady ? defaultScheduleCategoryOptions(cats, defaultCategoryId) : [];
  const selectedDefaultId = defaultOptions[0]?.id;

  const chooseDefaultCategory = async (id: number | null) => {
    if (defaultCategoryWrite.current || selectedDefaultId === id) return;
    defaultCategoryWrite.current = true;
    setSavingDefaultCategory(true);
    try {
      await save(SETTING_KEYS.scheduleDefaultCategoryId, id);
      setDefaultCategoryId(id);
    } catch {
      Alert.alert('기본 유형 저장 실패', '잠시 후 다시 시도해주세요.');
    } finally {
      defaultCategoryWrite.current = false;
      setSavingDefaultCategory(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={mobileStyles.screen}>
      <ScrollView contentContainerStyle={mobileStyles.content}>
        <BrandHeader title="설정" />
        <View style={mobileStyles.notice}>
          <Text style={[mobileStyles.label, styles.rowText]}>내 하루에 맞게 설정해요</Text>
          <BrandMark size={54} />
        </View>
        <Section title="알림" icon="bell">
          <SwitchRow
            label="알림 사용"
            detail="일정 알림을 받아요."
            value={notifEnabled}
            disabled={!notificationsReady || savingNotifications}
            onChange={(enabled) => void changeNotifications('global', enabled)}
          />
          <SwitchRow
            label="오늘 미완료 작업 알림"
            detail={summaryEnabled && notifEnabled && notificationPermissionStatus !== 'granted'
              ? '기기 설정에서 알림을 허용해 주세요.'
              : undefined}
            value={summaryEnabled}
            disabled={!notificationsReady || savingNotifications}
            onChange={(enabled) => void changeNotifications('summary', enabled)}
          />
          <SwitchRow
            label="알림에 일정 제목 표시"
            value={showTitle}
            disabled={!notifEnabled}
            onChange={async (v) => {
              setShowTitle(v);
              await save(SETTING_KEYS.notifShowTitle, v);
            }}
          />
          {summaryEnabled && notifEnabled && notificationPermissionStatus === 'granted' && exactAlarmBlocked && (
            <SettingsLink label="정확한 알람 설정" detail="오후 11시에 알림을 받으려면 알람 권한을 허용해 주세요."
              onPress={openExactAlarmSettings} />
          )}
          <SettingsLink label="알림 권한 설정" onPress={openNotificationSettings} />
          {!notifEnabled ? (
            <Text style={mobileStyles.muted}>
              끄면 새로 추가하거나 수정하는 일정에 알림이 걸리지 않습니다.
            </Text>
          ) : null}
        </Section>

        <Section title="화면" icon="screen">
          <SwitchRow
            label="완료된 일정 숨기기"
            detail="완료한 할 일을 목록에서 숨겨요."
            value={hideCompleted}
            onChange={async (v) => {
              setHideCompleted(v);
              try {
                await save(SETTING_KEYS.hideCompletedSchedules, v);
              } catch {
                setHideCompleted(!v); // E-25-4: 저장 실패 시 이전 값으로 롤백
              }
            }}
          />
        </Section>

        <Section title="할 일 유형" icon="layers">
          <SettingsLink label="유형 관리" detail="나만의 유형을 추가하고 관리해요." trailing={`${cats.length}개`}
            onPress={() => navigation.navigate(STACK_ROUTES.CategoryManager)} />
        </Section>

        <Section title="새 일정 기본값" icon="todo">
          <Text style={mobileStyles.muted}>기본 중요도</Text>
          <Segmented
            options={PRIORITY_OPTIONS}
            value={defaultPriority}
            onChange={async (v) => {
              setDefaultPriority(v);
              await save(SETTING_KEYS.scheduleDefaultPriority, v);
            }}
          />
          <Text style={mobileStyles.muted}>기본 유형</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {defaultOptions.map((c) => {
              const active = selectedDefaultId === c.id;
              return (
                <Pressable
                  key={String(c.id)}
                  accessibilityRole="button"
                  accessibilityLabel={active ? `${c.name}, 기본` : c.name}
                  accessibilityState={{ selected: active, disabled: savingDefaultCategory }}
                  disabled={savingDefaultCategory}
                  onPress={() => void chooseDefaultCategory(c.id)}
                  style={{
                    paddingVertical: 6,
                    paddingHorizontal: 12,
                    borderRadius: 16,
                    backgroundColor: active ? colors.peach : colors.field,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Text style={{ color: colors.ink }}>{c.name}</Text>
                  {active && <Text style={mobileStyles.muted}>기본</Text>}
                </Pressable>
              );
            })}
          </View>
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  group: { paddingHorizontal: 12, paddingVertical: 5, gap: 5 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingVertical: 5, gap: 9 },
  rowText: { flex: 1, gap: 3 },
});
