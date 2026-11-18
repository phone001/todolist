import { Alert, Linking } from 'react-native';

export function openNotificationSettings(): void {
  void Linking.openSettings().catch(() => {
    Alert.alert('기기 설정을 열 수 없습니다', '기기 설정에서 오늘뭐해의 알림 권한을 확인해 주세요.');
  });
}
