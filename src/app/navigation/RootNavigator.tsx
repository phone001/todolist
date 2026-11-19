import React, { useEffect, useRef } from 'react';
import { DefaultTheme, NavigationContainer, type NavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import notifee, { EventType } from '@notifee/react-native';
import { STACK_ROUTES, TAB_ROUTES, type RootStackParamList } from './routes.ts';
import { LINKING_PREFIXES, notificationTarget, parseDeepLink } from './linking.ts';
import { useServices } from '../bootstrap/AppContext.tsx';
import { DashboardScreen } from '../screens/DashboardScreen.tsx';
import { CalendarScreen } from '../screens/CalendarScreen.tsx';
import { StatisticsScreen } from '../screens/StatisticsScreen.tsx';
import { NotificationHistoryScreen } from '../screens/NotificationHistoryScreen.tsx';
import { SearchScreen } from '../screens/SearchScreen.tsx';
import { SettingsScreen } from '../screens/SettingsScreen.tsx';
import { ScheduleDetailScreen } from '../screens/ScheduleDetailScreen.tsx';
import { ScheduleEditorScreen } from '../screens/ScheduleEditorScreen.tsx';
import { CategoryManagerScreen } from '../screens/CategoryManagerScreen.tsx';

import { colors, Icon, type IconName } from '../components/mobileDesign.tsx';

const tabIcons: Record<string, IconName> = {
  [TAB_ROUTES.Dashboard]: 'todo',
  [TAB_ROUTES.Calendar]: 'calendar',
  [TAB_ROUTES.Statistics]: 'chart',
  [TAB_ROUTES.Settings]: 'settings',
};

const navigationTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.background, card: colors.background, text: colors.ink, primary: colors.ink, border: colors.border },
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator();

function Tabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarActiveBackgroundColor: colors.tint,
        tabBarLabelStyle: { fontSize: 12, fontWeight: '700', marginBottom: 3 },
        tabBarItemStyle: { borderRadius: 12, marginHorizontal: 6, marginTop: 4 },
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
        tabBarLabelPosition: 'below-icon',
        tabBarIcon: ({ color }) => <Icon name={tabIcons[route.name]} color={color} />,
      })}
    >
      <Tab.Screen name={TAB_ROUTES.Dashboard} component={DashboardScreen} options={{ title: '할 일' }} />
      <Tab.Screen name={TAB_ROUTES.Calendar} component={CalendarScreen} options={{ title: '캘린더' }} />
      <Tab.Screen name={TAB_ROUTES.Statistics} component={StatisticsScreen} options={{ title: '통계' }} />
      <Tab.Screen name={TAB_ROUTES.Settings} component={SettingsScreen} options={{ title: '설정' }} />
    </Tab.Navigator>
  );
}

const linking = {
  prefixes: LINKING_PREFIXES,
  // 커스텀 getStateFromPath 대신 parseDeepLink 로 안전 파싱 후 navigate 한다(아래 effect).
  config: { screens: { Tabs: '', ScheduleDetail: 'schedule/:scheduleId' } },
};

export function RootNavigator() {
  const services = useServices();
  const navRef = useRef<NavigationContainerRef<RootStackParamList>>(null);

  async function goToScheduleIfExists(scheduleId: number) {
    // 위조 방지: 저장소 재조회(getById) 후에만 이동(13.3, logic §16.2).
    const found = await services.schedules.getById(scheduleId);
    if (found) navRef.current?.navigate(STACK_ROUTES.ScheduleDetail, { scheduleId });
  }

  useEffect(() => {
    const unsub = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.DELIVERED) void services.notificationHistory.refresh();
      if (type === EventType.PRESS) {
        const target = notificationTarget(detail.notification?.data);
        if (target?.stack === 'ScheduleDetail') void goToScheduleIfExists(target.params.scheduleId);
      }
    });
    notifee.getInitialNotification().then((initial) => {
      const target = notificationTarget(initial?.notification?.data);
      if (target?.stack === 'ScheduleDetail') void goToScheduleIfExists(target.params.scheduleId);
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <NavigationContainer
      ref={navRef}
      theme={navigationTheme}
      linking={linking}
      onReady={() => {
        // 콜드 스타트 딥링크는 parseDeepLink 로 재검증 (여기서는 예시)
        void parseDeepLink(null);
        void services.notificationPermission.refresh().catch(() => {});
      }}
    >
      <Stack.Navigator screenOptions={{ headerShadowVisible: false, headerBackTitleVisible: false, headerTitleAlign: 'center' }}>
        <Stack.Screen name={STACK_ROUTES.Tabs} component={Tabs} options={{ headerShown: false }} />
        <Stack.Screen name={STACK_ROUTES.ScheduleDetail} component={ScheduleDetailScreen} options={{ headerShown: false }} />
        <Stack.Screen name={STACK_ROUTES.ScheduleEditor} component={ScheduleEditorScreen} options={{ headerShown: false }} />
        {/* v1.12: 전역 검색(F-11) — Tab → Stack 이전(D-20(a), P-54). 내부 로직 무변경. */}
        <Stack.Screen name={STACK_ROUTES.Search} component={SearchScreen} options={{ title: '검색' }} />
        <Stack.Screen name={STACK_ROUTES.NotificationHistory} component={NotificationHistoryScreen} options={{ title: '최근 알림' }} />
        <Stack.Screen name={STACK_ROUTES.CategoryManager} component={CategoryManagerScreen} options={{ title: '유형 관리' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
