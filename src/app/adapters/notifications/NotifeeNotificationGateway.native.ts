/**
 * @notifee/react-native 기반 NotificationGateway 어댑터 (네이티브 바인딩).
 * 설계 근거: document/architect/logic.md 6, v1.1 §16.5, nfr §1.1 (TimestampTrigger, 정확 알람).
 * 환경 제약: notifee 의존 → 파이프라인 미실행(정적 리뷰). 온디바이스 검증.
 */
import notifee, {
  AndroidImportance,
  TimestampTrigger,
  TriggerType,
  AuthorizationStatus,
} from '@notifee/react-native';
import { PermissionsAndroid, Platform } from 'react-native';
import type { NotificationGateway, NotificationRequest, PermissionStatus } from '../../../core/ports/gateways.ts';
import type { DisplayedNotificationSource, NotificationHistoryEntry } from '../../services/notificationHistoryService.ts';
import { parseDisplayedNotification } from './displayedNotification.ts';
import { normalizePermission } from '../errors.ts';
import { lacksExactAlarmPermission } from './openNotificationSettings.native.ts';

const androidNotificationPrompt = Platform.OS === 'android' && Number(Platform.Version) >= 33;

const CHANNEL_ID = 'schedule-reminders';
export const ANDROID_NOTIFICATION_ICON = 'ic_notification';

export class NotifeeNotificationGateway implements NotificationGateway, DisplayedNotificationSource {
  private permission: PermissionStatus = 'undetermined';
  private channelReady = false;

  private async ensureChannel(): Promise<void> {
    if (this.channelReady) return;
    await notifee.createChannel({
      id: CHANNEL_ID,
      name: '일정 알림',
      importance: AndroidImportance.HIGH,
    });
    this.channelReady = true;
  }

  canRequestPermission(status: PermissionStatus): boolean {
    if (Platform.OS === 'android') return androidNotificationPrompt && status !== 'granted';
    return status === 'undetermined';
  }

  async requestPermission(): Promise<PermissionStatus> {
    if (androidNotificationPrompt) {
      const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      const granted = result === PermissionsAndroid.RESULTS.GRANTED;
      this.permission = granted ? 'granted' : 'denied';
      // A retryable denial doesn't require a trip to the device settings.
      return result === PermissionsAndroid.RESULTS.DENIED ? 'undetermined' : this.permission;
    }
    if (Platform.OS === 'android') return this.refreshPermission();
    const settings = await notifee.requestPermission();
    return this.updatePermission(settings.authorizationStatus);
  }

  async refreshPermission(): Promise<PermissionStatus> {
    const settings = await notifee.getNotificationSettings();
    return this.updatePermission(settings.authorizationStatus);
  }

  private updatePermission(status: AuthorizationStatus): PermissionStatus {
    this.permission =
      status === AuthorizationStatus.AUTHORIZED ||
      status === AuthorizationStatus.PROVISIONAL
        ? 'granted'
        : status === AuthorizationStatus.DENIED
          ? 'denied'
          : 'undetermined';
    return this.permission;
  }

  getPermission(): PermissionStatus {
    return this.permission;
  }

  async listDisplayed(): Promise<NotificationHistoryEntry[]> {
    const displayed = await notifee.getDisplayedNotifications();
    return displayed.map(parseDisplayedNotification).filter((entry) => entry !== null);
  }

  readonly timestampTriggerLimit = Platform.OS === 'ios' ? 64 : 50;

  listPendingIds(): Promise<string[]> {
    return notifee.getTriggerNotificationIds();
  }

  async listDisplayedIds(): Promise<string[]> {
    const displayed = await notifee.getDisplayedNotifications();
    return displayed.map((entry) => entry.id ?? entry.notification.id).filter((id): id is string => typeof id === 'string');
  }

  async schedule(request: NotificationRequest): Promise<string> {
    await this.ensureChannel();
    if (!request.data) {
      if (await lacksExactAlarmPermission()) throw new Error('SUMMARY_EXACT_ALARM_DISABLED');
      if (request.at <= Date.now()) throw new Error('SUMMARY_TRIGGER_EXPIRED');
    }
    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: request.at,
      alarmManager: { allowWhileIdle: true }, // Android 정확 알람(권한 시)
    };
    await notifee.createTriggerNotification(
      {
        id: request.id, // 결정적 ID → 재예약 멱등(logic 6)
        title: request.title,
        body: request.body,
        ...(request.data && { data: { scheduleId: String(request.data.scheduleId) } }), // payload 는 정수 ID 만(13.3)
        android: { channelId: CHANNEL_ID, smallIcon: ANDROID_NOTIFICATION_ICON, pressAction: { id: 'default' } },
        ios: { sound: 'default' },
      },
      trigger,
    );
    return request.id;
  }

  async cancel(osRequestId: string): Promise<void> {
    await notifee.cancelTriggerNotification(osRequestId);
  }

  async cancelAll(): Promise<void> {
    await notifee.cancelTriggerNotifications();
  }
}

export { normalizePermission };
