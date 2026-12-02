/**
 * 외부 시스템 게이트웨이 포트 (OS 알림 / OS 캘린더 / OAuth / 보안 저장소 / 로그 / 워치 채널).
 * 설계 근거: document/architect/logic.md 0.1, 9 (API 설계), 13 (보안 설계), §17 (워치).
 */
import type { WatchSnapshot, WatchToggleAck, WatchToggleOp } from '../watchSync/types.ts';

export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface NotificationRequest {
  /** 결정적 ID (예: `rem-<reminderId>`). 재예약 시 멱등성 보장. */
  id: string;
  /** 발송 예정 시각 (epoch ms). */
  at: number;
  title: string;
  body: string;
  /** payload 는 정수 ID 만. 수신 시 저장소 재조회로 검증(13.3). */
  data?: { scheduleId: number };
}

export interface NotificationGateway {
  requestPermission(): Promise<PermissionStatus>;
  getPermission(): PermissionStatus;
  /** OS 알림 예약. OS 예약 식별자를 반환. */
  schedule(request: NotificationRequest): Promise<string>;
  cancel(osRequestId: string): Promise<void>;
  cancelAll(): Promise<void>;
  listPendingIds(): Promise<string[]>;
  listDisplayedIds(): Promise<string[]>;
  readonly timestampTriggerLimit: number;
}

export interface ExternalCalendar {
  id: string;
  title: string;
  allowsModifications: boolean;
}

export interface ExternalEvent {
  calendarId: string;
  eventId: string;
  title: string;
  notes: string | null;
  startAt: number;
  endAt: number | null;
  updatedAt: number | null;
}

export interface CalendarGateway {
  requestPermission(): Promise<PermissionStatus>;
  getPermission(): PermissionStatus;
  listCalendars(): Promise<ExternalCalendar[]>;
  fetchEvents(fromTs: number, toTs: number, calendarIds: string[]): Promise<ExternalEvent[]>;
  createEvent(calendarId: string, event: Omit<ExternalEvent, 'calendarId' | 'eventId'>): Promise<string>;
  updateEvent(calendarId: string, eventId: string, patch: Partial<ExternalEvent>): Promise<void>;
  deleteEvent(calendarId: string, eventId: string): Promise<void>;
}

/** OAuth 2.0 + PKCE 결과 토큰 셋. 값은 절대 DB 에 저장하지 않는다(13.4). */
export interface TokenSet {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresAt: number;
  provider?: string;
  subject?: string;
  displayName?: string;
}

export interface AuthGateway {
  authorize(): Promise<TokenSet>;
  refresh(refreshToken: string): Promise<TokenSet>;
  revoke(token: string): Promise<void>;
}

/** OS 보안 저장소(Keychain/Keystore) 포트. 토큰/DB 키 전용. */
export interface TokenStore {
  save(ref: string, tokens: TokenSet): Promise<void>;
  load(ref: string): Promise<TokenSet | null>;
  clear(ref: string): Promise<void>;
}

/**
 * 폰 ↔ 워치 채널 포트 (F-19). iOS = WatchConnectivity(`WCSession`); Android = no-op.
 * 설계 근거: document/architect/logic.md 0.1, §17.2, §13.9.
 *
 * 전송/활성화 예외는 폰 흐름을 저해하지 않는다(베스트-에포트, NFR-12) — 구현체·호출부
 * 양쪽이 실패를 격리한다. `GATEWAY_WATCH_UNAVAILABLE`(logic §0.2).
 */
export interface WatchSyncGateway {
  /** iOS + 페어드 워치 확장 지원 여부. false 면 모든 메서드는 조용히 no-op. */
  isSupported(): boolean;
  /** `WCSession.activate()`. 활성 전에는 전송을 큐잉하거나 skip. */
  activate(): Promise<void>;
  /** 폰 → 워치 스냅샷 전송(`updateApplicationContext` + 도달 시 `sendMessage`). 실패해도 throw 하지 않음. */
  sendSnapshot(snapshot: WatchSnapshot): Promise<void>;
  /** 워치 → 폰 완료 토글 op 수신 콜백 등록(`didReceiveMessage`/`didReceiveUserInfo`). */
  onIncomingToggle(cb: (op: WatchToggleOp) => void): void;
  /** op 처리 결과를 워치에 알림(`replyHandler` 또는 다음 `applicationContext.ackedOpIds`). */
  ack(opId: string, result: WatchToggleAck): Promise<void>;
}

/**
 * 원격 푸시(FCM) 수신 메시지. 표시 전용 문자열 — 코드 실행/딥링크로 해석하지 않는다(§13.10).
 * 설계 근거: document/architect/logic.md §19.2.
 */
export interface RemotePushMessage {
  title?: string;
  body?: string;
  data?: Record<string, string>;
}

/**
 * 원격 푸시 수신 인프라 포트 (F-27, 신규 v1.23). iOS = FCM/APNs(`@react-native-firebase/messaging`);
 * Android = no-op(P-74). 설계 근거: document/architect/logic.md 0.1, §19.2, §16.5, §13.10.
 *
 * 전 메서드가 어댑터 내부에서 예외를 포획하고 실패를 나타내는 값(`null`/`false`)만 반환한다 —
 * 절대 throw 하지 않는다(E-27-2, AC-99). `WatchSyncGateway.sendSnapshot` 과 동일한 실패 격리 원칙.
 * `GATEWAY_PUSH_REGISTRATION_FAILED`(logic §0.2).
 */
export interface RemotePushGateway {
  /** iOS 만 true(P-74). false 면 모든 메서드는 조용히 no-op. */
  isSupported(): boolean;
  /** APNs 디바이스 토큰 → FCM 토큰 발급. 실패해도 throw 하지 않고 `null` 반환(E-27-2). */
  register(): Promise<string | null>;
  /** 토픽 구독. best-effort — 실패해도 throw 하지 않고 `false` 반환. */
  subscribeToTopic(topic: string): Promise<boolean>;
  /** 토픽 해지. best-effort — 실패해도 throw 하지 않고 `false` 반환. */
  unsubscribeFromTopic(topic: string): Promise<boolean>;
  /** FCM 토큰 로테이션 이벤트 구독(부트스트랩 1회 등록). */
  onTokenRefresh(cb: (token: string) => void): void;
  /** 포그라운드 수신 이벤트 구독(부트스트랩 1회 등록). 백그라운드/종료는 iOS 표준 알림에 위임(E-27-3). */
  onMessage(cb: (message: RemotePushMessage) => void): void;
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** 구조적 로거. 구현체는 민감정보 마스킹 책임을 진다(nfr.md 5.1). */
export interface Logger {
  log(level: LogLevel, event: string, fields?: Record<string, unknown>): void;
  metric(name: string, value?: number): void;
}
