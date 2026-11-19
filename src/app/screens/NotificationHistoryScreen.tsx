import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import notifee, { EventType } from '@notifee/react-native';
import { useServices } from '../bootstrap/AppContext.tsx';
import { mobileStyles } from '../components/mobileDesign.tsx';
import type { NotificationHistoryEntry } from '../services/notificationHistoryService.ts';

export function NotificationHistoryScreen() {
  const { notificationHistory } = useServices();
  const { bottom } = useSafeAreaInsets();
  const [entries, setEntries] = useState<NotificationHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++revision.current;
    setLoading(true);
    const result = await notificationHistory.refresh();
    if (request !== revision.current) return;
    if (result.entries !== null) setEntries(result.entries);
    setFailed(result.failed);
    setLoading(false);
  }, [notificationHistory]);

  useFocusEffect(useCallback(() => {
    void refresh();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    const unsubscribe = notifee.onForegroundEvent(({ type }) => {
      if (type === EventType.DELIVERED) void refresh();
    });
    return () => {
      revision.current += 1;
      appState.remove();
      unsubscribe();
    };
  }, [refresh]));

  return (
    <FlatList
      style={mobileStyles.screen}
      contentContainerStyle={[mobileStyles.content, { paddingBottom: bottom + 24 }]}
      data={entries}
      keyExtractor={(item) => JSON.stringify([item.notificationId, item.occurredAt])}
      renderItem={({ item }) => (
        <View style={[mobileStyles.card, styles.card]}>
          <Text style={mobileStyles.label}>{item.title || '알림'}</Text>
          {item.body !== null && <Text style={mobileStyles.body}>{item.body}</Text>}
          <Text style={mobileStyles.muted}>
            {new Date(item.occurredAt).toLocaleString('ko-KR', {
              year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
            })}
          </Text>
        </View>
      )}
      ListHeaderComponent={
        failed ? (
          <View style={styles.status}>
            <Text accessibilityRole="alert" style={mobileStyles.body}>최근 알림을 불러오지 못했어요.</Text>
            <Pressable accessibilityRole="button" onPress={() => void refresh()} style={mobileStyles.action}>
              <Text style={mobileStyles.actionText}>다시 시도</Text>
            </Pressable>
          </View>
        ) : null
      }
      ListEmptyComponent={
        loading ? <ActivityIndicator accessibilityLabel="알림 불러오는 중" /> :
          failed ? null : <Text style={[mobileStyles.muted, styles.empty]}>최근 3일간 받은 알림이 없어요.</Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  card: { padding: 12, gap: 4 },
  status: { paddingVertical: 8, gap: 8 },
  empty: { textAlign: 'center', paddingVertical: 24 },
});
