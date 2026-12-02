import notifee, { AndroidNotificationSetting } from '@notifee/react-native';
import { Alert, Linking, Platform } from 'react-native';

export async function lacksExactAlarmPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 31) return false;
  const { android } = await notifee.getNotificationSettings();
  return android.alarm === AndroidNotificationSetting.DISABLED;
}

export function openExactAlarmSettings(): void {
  void notifee.openAlarmPermissionSettings().catch(() => {
    Alert.alert('기기 설정을 열 수 없습니다', '기기 설정에서 오늘뭐해의 알람 권한을 확인해 주세요.');
  });
}

export function openNotificationSettings(): void {
  void Linking.openSettings().catch(() => {
    Alert.alert('기기 설정을 열 수 없습니다', '기기 설정에서 오늘뭐해의 알림 권한을 확인해 주세요.');
  });
}
