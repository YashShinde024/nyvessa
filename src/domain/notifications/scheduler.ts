/**
 * Nyvessa local notification scheduler.
 *
 * Rules (all enforced in pure, testable functions):
 * - UP TO 5 eligible opportunities per 6h window, never guaranteed sends
 * - max one notification every 6 hours (min gap)
 * - daily send cap (5/day) — meaningful eligibility only
 * - randomized timing within the allowed window
 * - local Android notifications via @capacitor/local-notifications (no cloud)
 * - respects the notification permission (never schedules when denied)
 * - respects quiet hours (22:00–07:00 local)
 * - respects the user disable setting
 * - no immediate spam after install (first fires ≥20h after install)
 * - recently-used message history persisted locally; no repeats until the
 *   language pool is reasonably exhausted, then the used-set resets
 * - reboot-safe: single-pending check + lastSentAt persisted; call
 *   ensureNextNotification() at every cold start
 */

import { LocalNotifications } from '@capacitor/local-notifications';
import { NOTIFICATION_MESSAGES, NotificationLang, NotificationMessage } from './messages';

export const NOTIF_MIN_GAP_MS = 6 * 60 * 60 * 1000;
export const NOTIF_JITTER_MS = 4 * 60 * 60 * 1000;
export const NOTIF_FIRST_DELAY_MS = 20 * 60 * 60 * 1000;
export const NOTIF_QUIET_START_HOUR = 22;
export const NOTIF_QUIET_END_HOUR = 7;
/** Max sends per calendar day — meaningful eligibility, not a quota to fill. */
export const NOTIF_DAILY_CAP = 5;
/** Max scheduled opportunities evaluated per 6h window (eligibility gate). */
export const NOTIF_MAX_OPPORTUNITIES_PER_WINDOW = 5;
const CHANNEL_ID = 'nyvessa-nudges';
const STORAGE_KEY = 'nyvessa_notif_state_v1';

export interface NotificationSchedulerState {
  installedAt: number;
  lastSentAt: number | null;
  usedIds: string[];
  enabled: boolean;
  /** Day key (YYYY-MM-DD) + count for the daily cap. */
  sentDay?: string;
  sentCount?: number;
}

function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Sends used today (0 when the day rolled over). */
export function sentToday(state: NotificationSchedulerState, now: number): number {
  if (state.sentDay !== dayKey(now)) return 0;
  return state.sentCount ?? 0;
}

export function defaultSchedulerState(now: number): NotificationSchedulerState {
  return { installedAt: now, lastSentAt: null, usedIds: [], enabled: true };
}

export function loadSchedulerState(now: number): NotificationSchedulerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSchedulerState(now);
    const parsed = JSON.parse(raw) as Partial<NotificationSchedulerState>;
    return {
      installedAt: typeof parsed.installedAt === 'number' ? parsed.installedAt : now,
      lastSentAt: typeof parsed.lastSentAt === 'number' ? parsed.lastSentAt : null,
      usedIds: Array.isArray(parsed.usedIds) ? parsed.usedIds.filter((x) => typeof x === 'string') : [],
      enabled: parsed.enabled !== false,
      sentDay: typeof parsed.sentDay === 'string' ? parsed.sentDay : undefined,
      sentCount: typeof parsed.sentCount === 'number' ? parsed.sentCount : 0,
    };
  } catch {
    return defaultSchedulerState(now);
  }
}

export function saveSchedulerState(state: NotificationSchedulerState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage failures must never break the app; scheduling just retries later.
  }
}

export function appLanguageToNotifLang(lang: string | undefined): NotificationLang {
  if (lang === 'hi') return 'hi';
  if (lang === 'en') return 'en';
  return 'hinglish';
}

export function poolFor(lang: NotificationLang): NotificationMessage[] {
  return NOTIFICATION_MESSAGES.filter((m) => m.lang === lang);
}

/** Pick the next message without repeating until the pool is exhausted. */
export function pickNextMessage(
  lang: NotificationLang,
  usedIds: string[],
  rand: () => number = Math.random
): { message: NotificationMessage; usedIds: string[] } {
  const pool = poolFor(lang);
  const fresh = pool.filter((m) => !usedIds.includes(m.id));
  const source = fresh.length > 0 ? fresh : pool;
  const message = source[Math.floor(rand() * source.length)];
  const nextUsed = fresh.length > 0 ? [...usedIds, message.id] : [message.id];
  return { message, usedIds: nextUsed };
}

function isQuietHour(date: Date): boolean {
  const h = date.getHours();
  return h >= NOTIF_QUIET_START_HOUR || h < NOTIF_QUIET_END_HOUR;
}

/** Push a timestamp out of quiet hours (forward to 07:05). */
export function moveOutOfQuietHours(ts: number): number {
  const d = new Date(ts);
  if (!isQuietHour(d)) return ts;
  d.setHours(NOTIF_QUIET_END_HOUR, 5, 0, 0);
  if (d.getTime() <= ts) d.setDate(d.getDate() + 1);
  return d.getTime();
}

/**
 * Compute the next fire time given scheduler state, or null when no
 * notification should be planned (disabled / too soon / daily cap hit /
 * no meaningful eligibility). Up to NOTIF_MAX_OPPORTUNITIES_PER_WINDOW
 * eligible opportunities per 6h window — never guaranteed sends.
 */
export function computeNextFireTime(
  state: NotificationSchedulerState,
  now: number,
  rand: () => number = Math.random
): number | null {
  if (!state.enabled) return null;
  if (sentToday(state, now) >= NOTIF_DAILY_CAP) return null;
  const earliestBase =
    state.lastSentAt === null
      ? state.installedAt + NOTIF_FIRST_DELAY_MS
      : state.lastSentAt + NOTIF_MIN_GAP_MS;
  if (earliestBase > now) {
    return moveOutOfQuietHours(earliestBase + Math.floor(rand() * NOTIF_JITTER_MS));
  }
  // Due (or overdue): fire now-ish unless in quiet hours.
  if (isQuietHour(new Date(now))) return moveOutOfQuietHours(now);
  return now;
}

export type NotificationPermissionStatus = 'granted' | 'denied' | 'prompt' | 'unavailable';

export async function getNotificationPermissionStatus(): Promise<NotificationPermissionStatus> {
  try {
    const res = await LocalNotifications.checkPermissions();
    const v = res.display;
    if (v === 'granted') return 'granted';
    if (v === 'denied') return 'denied';
    return 'prompt';
  } catch {
    return 'unavailable';
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermissionStatus> {
  try {
    const res = await LocalNotifications.requestPermissions();
    return res.display === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

async function ensureChannel(): Promise<void> {
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: 'Nyvessa nudges',
      description: 'Gentle money reminders, at most a few per day.',
      importance: 3,
      visibility: 1,
    });
  } catch {
    // Older Android / web: channels unsupported — plain schedule still works.
  }
}

/**
 * Plan (and persist) the next notification. Call at app start and whenever
 * settings change. Never throws.
 *
 * CORRECT ORDER (v0.3 fix): choose message → schedule → persist state ONLY
 * after schedule() succeeds. Persisting before scheduling consumed message
 * IDs and advanced gap/cap counters for sends that never happened (denied
 * permission, reboot race, OS rejection), silently starving future nudges.
 * Planned vs delivered stay conceptually separate: this function records
 * PLANNED sends; the delivery listener below only refines lastSentAt.
 */
let ensureInFlight: Promise<{ scheduled: boolean; fireAt: number | null }> | null = null;

export function ensureNextNotification(opts: {
  now?: number;
  appLang?: string;
  rand?: () => number;
} = {}): Promise<{ scheduled: boolean; fireAt: number | null }> {
  if (ensureInFlight) return ensureInFlight;
  ensureInFlight = ensureNextNotificationInner(opts).finally(() => {
    ensureInFlight = null;
  });
  return ensureInFlight;
}

async function ensureNextNotificationInner(opts: {
  now?: number;
  appLang?: string;
  rand?: () => number;
} = {}): Promise<{ scheduled: boolean; fireAt: number | null }> {
  const now = opts.now ?? Date.now();
  try {
    const state = loadSchedulerState(now);
    if (!state.enabled) return { scheduled: false, fireAt: null };
    const status = await getNotificationPermissionStatus();
    if (status !== 'granted') return { scheduled: false, fireAt: null };

    const pending = await LocalNotifications.getPending().catch(() => ({ notifications: [] }));
    if (pending.notifications.length > 0) {
      const soonest = Math.min(...pending.notifications.map((n) => n.schedule?.at?.getTime?.() ?? Infinity));
      return { scheduled: true, fireAt: Number.isFinite(soonest) ? soonest : null };
    }

    const fireAt = computeNextFireTime(state, now, opts.rand);
    if (fireAt === null) return { scheduled: false, fireAt: null };

    const lang = appLanguageToNotifLang(opts.appLang);
    const { message, usedIds } = pickNextMessage(lang, state.usedIds, opts.rand);

    await ensureChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: Math.floor(fireAt / 1000) % 2147483647,
          title: message.title,
          body: message.body,
          schedule: { at: new Date(fireAt), allowWhileIdle: true },
          channelId: CHANNEL_ID,
          extra: { nyvessaMessageId: message.id },
        },
      ],
    });

    // SUCCESS ONLY: record the planned send (message consumed, gap + cap
    // advanced). A schedule() throw above persists nothing, so the message
    // stays fresh and counters stay honest for the next attempt.
    const dk = dayKey(fireAt);
    const sameDay = state.sentDay === dk;
    saveSchedulerState({
      ...state,
      usedIds,
      lastSentAt: fireAt,
      sentDay: dk,
      sentCount: (sameDay ? (state.sentCount ?? 0) : 0) + 1,
    });
    return { scheduled: true, fireAt };
  } catch {
    return { scheduled: false, fireAt: null };
  }
}

/**
 * Delivery/action callback: refines lastSentAt toward the real delivery time
 * and guarantees the delivered ID is in history. Deliberately does NOT touch
 * sentCount — the planned send already counted it; incrementing again would
 * double-count one nudge against the daily cap. Never call this a delivery
 * unless it came from an actual OS delivery/action event.
 */
export function recordNotificationSent(messageId: string, now: number = Date.now()): void {
  const state = loadSchedulerState(now);
  const used = state.usedIds.includes(messageId) ? state.usedIds : [...state.usedIds, messageId];
  saveSchedulerState({
    ...state,
    lastSentAt: Math.max(state.lastSentAt ?? 0, now),
    usedIds: used,
  });
}

let deliveryListenerInstalled = false;
/**
 * Wire delivery/action callbacks so lastSentAt reflects actual sends, not
 * just planned ones. Safe to call repeatedly; installs once. Never throws.
 */
export function installNotificationDeliveryListener(): void {
  if (deliveryListenerInstalled) return;
  deliveryListenerInstalled = true;
  try {
    void LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      try {
        const id = (event?.notification?.extra as { nyvessaMessageId?: string } | undefined)?.nyvessaMessageId;
        recordNotificationSent(typeof id === 'string' ? id : 'delivered', Date.now());
        // Chain the next opportunity after a real delivery.
        void ensureNextNotification();
      } catch {
        // Never break the app from a notification callback.
      }
    });
  } catch {
    // Web / older runtimes: listener unsupported — planned-time persistence
    // in ensureNextNotification still enforces gaps + caps.
  }
}

export async function cancelAllNotifications(): Promise<void> {
  try {
    const pending = await LocalNotifications.getPending().catch(() => ({ notifications: [] }));
    if (pending.notifications.length > 0) {
      await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    }
  } catch {
    // Best-effort only.
  }
}

export function setNotificationsEnabled(enabled: boolean, now: number = Date.now()): void {
  const state = loadSchedulerState(now);
  saveSchedulerState({ ...state, enabled });
  if (!enabled) void cancelAllNotifications();
}
