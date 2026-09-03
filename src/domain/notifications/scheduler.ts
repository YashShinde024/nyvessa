/**
 * Nyvessa local notification scheduler.
 *
 * Rules (all enforced in pure, testable functions):
 * - max one notification every 6 hours
 * - randomized timing within the allowed window
 * - local Android notifications via @capacitor/local-notifications (no cloud)
 * - respects the notification permission (never schedules when denied)
 * - respects quiet hours (22:00–07:00 local)
 * - respects the user disable setting
 * - no immediate spam after install (first fires ≥20h after install)
 * - recently-used message history persisted locally; no repeats until the
 *   language pool is reasonably exhausted, then the used-set resets
 */

import { LocalNotifications } from '@capacitor/local-notifications';
import { NOTIFICATION_MESSAGES, NotificationLang, NotificationMessage } from './messages';

export const NOTIF_MIN_GAP_MS = 6 * 60 * 60 * 1000;
export const NOTIF_JITTER_MS = 4 * 60 * 60 * 1000;
export const NOTIF_FIRST_DELAY_MS = 20 * 60 * 60 * 1000;
export const NOTIF_QUIET_START_HOUR = 22;
export const NOTIF_QUIET_END_HOUR = 7;
const CHANNEL_ID = 'nyvessa-nudges';
const STORAGE_KEY = 'nyvessa_notif_state_v1';

export interface NotificationSchedulerState {
  installedAt: number;
  lastSentAt: number | null;
  usedIds: string[];
  enabled: boolean;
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
 * notification should be planned (disabled / too soon).
 */
export function computeNextFireTime(
  state: NotificationSchedulerState,
  now: number,
  rand: () => number = Math.random
): number | null {
  if (!state.enabled) return null;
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
 */
export async function ensureNextNotification(opts: {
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
    saveSchedulerState({ ...state, usedIds });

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
    return { scheduled: true, fireAt };
  } catch {
    return { scheduled: false, fireAt: null };
  }
}

/** Record a delivery so throttling + history stay correct. Call on action/listen. */
export function recordNotificationSent(messageId: string, now: number = Date.now()): void {
  const state = loadSchedulerState(now);
  saveSchedulerState({ ...state, lastSentAt: now, usedIds: [...state.usedIds, messageId] });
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
