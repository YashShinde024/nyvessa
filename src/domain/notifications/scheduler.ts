/**
 * Nyvessa local notification scheduler.
 *
 * Rules (all enforced in pure, testable functions):
 * - max one notification every 6 hours (min gap)
 * - daily send cap (5/day) — meaningful eligibility only
 * - randomized timing within the allowed window
 * - local Android notifications via @capacitor/local-notifications (no cloud)
 * - respects the notification permission (never schedules when denied)
 * - respects the user's explicit preferences (master switch + reminder time +
 *   categories). There is NO hidden time-based suppression: no quiet hours,
 *   no night/evening/bedtime blocks. Scheduling works across all times of day.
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
/** Max sends per calendar day — meaningful eligibility, not a quota to fill. */
export const NOTIF_DAILY_CAP = 5;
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
  /**
   * Explicit user preferences (no hidden time suppression anywhere).
   * reminderTime: local "HH:mm" the daily nudge prefers; null = flexible.
   * categories: per-surface opt-ins; all default true.
   */
  reminderTime?: string | null;
  categories?: {
    dailyReminder?: boolean;
    insights?: boolean;
    monthlyReplay?: boolean;
    security?: boolean;
  };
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
  return {
    installedAt: now,
    lastSentAt: null,
    usedIds: [],
    enabled: true,
    reminderTime: null,
    categories: { dailyReminder: true, insights: true, monthlyReplay: true, security: true },
  };
}

const DEFAULT_CATEGORIES = { dailyReminder: true, insights: true, monthlyReplay: true, security: true };

function normalizeCategories(
  c: NotificationSchedulerState['categories']
): NonNullable<NotificationSchedulerState['categories']> {
  return { ...DEFAULT_CATEGORIES, ...(c || {}) };
}

export function isValidReminderTime(v: unknown): v is string {
  return typeof v === 'string' && /^([01]?\d|2[0-3]):([0-5]\d)$/.test(v.trim());
}

export function setReminderTime(time: string | null, now: number = Date.now()): void {
  const state = loadSchedulerState(now);
  const t = typeof time === 'string' ? time.trim() : '';
  saveSchedulerState({ ...state, reminderTime: t && isValidReminderTime(t) ? t : null });
  // Re-plan so the new preference takes effect immediately.
  void ensureNextNotification();
}

export function setNotificationCategory(
  key: keyof NonNullable<NotificationSchedulerState['categories']>,
  value: boolean,
  now: number = Date.now()
): void {
  const state = loadSchedulerState(now);
  saveSchedulerState({ ...state, categories: { ...normalizeCategories(state.categories), [key]: value } });
}

export function getNotificationPreferences(now: number = Date.now()): {
  enabled: boolean;
  reminderTime: string | null;
  categories: NonNullable<NotificationSchedulerState['categories']>;
} {
  const state = loadSchedulerState(now);
  return {
    enabled: state.enabled,
    reminderTime: state.reminderTime ?? null,
    categories: normalizeCategories(state.categories),
  };
}

export function loadSchedulerState(now: number): NotificationSchedulerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSchedulerState(now);
    const parsed = JSON.parse(raw) as Partial<NotificationSchedulerState>;
    const reminderTime =
      typeof parsed.reminderTime === 'string' && isValidReminderTime(parsed.reminderTime)
        ? parsed.reminderTime.trim()
        : null;
    return {
      installedAt: typeof parsed.installedAt === 'number' ? parsed.installedAt : now,
      lastSentAt: typeof parsed.lastSentAt === 'number' ? parsed.lastSentAt : null,
      usedIds: Array.isArray(parsed.usedIds) ? parsed.usedIds.filter((x) => typeof x === 'string') : [],
      enabled: parsed.enabled !== false,
      sentDay: typeof parsed.sentDay === 'string' ? parsed.sentDay : undefined,
      sentCount: typeof parsed.sentCount === 'number' ? parsed.sentCount : 0,
      reminderTime,
      categories: normalizeCategories(parsed.categories),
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
  let pool = poolFor(lang);
  // Fallback: never crash on an empty/unknown language pool.
  if (pool.length === 0) pool = NOTIFICATION_MESSAGES.filter((m) => m.lang === 'en');
  if (pool.length === 0) pool = NOTIFICATION_MESSAGES;
  if (pool.length === 0) throw new Error('No notification messages available.');
  const fresh = pool.filter((m) => !usedIds.includes(m.id));
  const source = fresh.length > 0 ? fresh : pool;
  const message = source[Math.floor(rand() * source.length)];
  const nextUsed = fresh.length > 0 ? [...usedIds, message.id] : [message.id];
  return { message, usedIds: nextUsed };
}

/**
 * Compute the next fire time given scheduler state, or null when no
 * notification should be planned (disabled / category off / too soon /
 * daily cap hit). Works across ALL times of day: the only time shaping is
 * the user's explicit reminderTime preference. Never guaranteed sends.
 */
export function computeNextFireTime(
  state: NotificationSchedulerState,
  now: number,
  rand: () => number = Math.random
): number | null {
  if (!state.enabled) return null;
  if (normalizeCategories(state.categories).dailyReminder === false) return null;
  if (sentToday(state, now) >= NOTIF_DAILY_CAP) return null;
  const jitter = Math.floor(rand() * NOTIF_JITTER_MS);
  const earliestBase =
    state.lastSentAt === null
      ? state.installedAt + NOTIF_FIRST_DELAY_MS
      : state.lastSentAt + NOTIF_MIN_GAP_MS;
  if (earliestBase > now) {
    // Gap not elapsed: next opportunity after the gap + jitter.
    // All hours are eligible — no night suppression.
    return earliestBase + jitter;
  }
  // Due (or overdue): fire now, unless the user set an explicit reminder
  // time later today — then wait for it. A past-today time means now.
  const pref = typeof state.reminderTime === 'string' ? state.reminderTime.trim() : '';
  if (pref && isValidReminderTime(pref)) {
    const [hh, mm] = pref.split(':').map(Number);
    const cand = new Date(now);
    cand.setHours(hh, mm, 0, 0);
    if (cand.getTime() >= now) return cand.getTime();
  }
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
      const times = pending.notifications.map((n) => {
        const at = (n as { schedule?: { at?: unknown } }).schedule?.at;
        if (at instanceof Date) return at.getTime();
        if (typeof at === 'string' || typeof at === 'number') {
          const t = new Date(at).getTime();
          return Number.isFinite(t) ? t : Infinity;
        }
        return Infinity;
      });
      const soonest = Math.min(...times);
      if (Number.isFinite(soonest)) {
        // Stale-pending guard (0.6.3): a reboot/or OS drop can leave a
        // past-due pending that will never fire. Believing it wedges the
        // planner at "scheduled" forever — cancel and plan fresh instead.
        if (soonest < now - NOTIF_MIN_GAP_MS) {
          try {
            await LocalNotifications.cancel({
              notifications: pending.notifications.map((n) => ({ id: n.id })),
            });
          } catch {
            // Best-effort: fall through and plan fresh regardless.
          }
        } else {
          return { scheduled: true, fireAt: soonest };
        }
      } else {
        return { scheduled: true, fireAt: null };
      }
    }

    const fireAt = computeNextFireTime(state, now, opts.rand);
    if (fireAt === null) return { scheduled: false, fireAt: null };

    const lang = appLanguageToNotifLang(opts.appLang);
    const { message, usedIds } = pickNextMessage(lang, state.usedIds, opts.rand);

    await ensureChannel();
    // Unique ID per schedule (fireAt seconds + message hash): same-second
    // reschedules after reboot/manual re-plan never collide.
    let hash = 0;
    for (let i = 0; i < message.id.length; i++) hash = (hash * 31 + message.id.charCodeAt(i)) >>> 0;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: (Math.floor(fireAt / 1000) * 131 + (hash % 100000)) % 2147483647,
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
 * Deep-link continuity: a tapped nudge lands where it points, never dumped
 * at Home. logging → Capture (act now); balance → Home position;
 * everything else → Insights (the story behind the nudge).
 * Unknown ids fall back to Home — never a dead end, never a crash.
 */
export type NotificationDestination = 'dashboard' | 'transactions' | 'capture' | 'insights' | 'settings';

export function destinationForMessage(messageId: string): NotificationDestination {
  if (typeof messageId !== 'string') return 'dashboard';
  if (messageId.includes('-log-')) return 'capture';
  if (messageId.includes('-bal-')) return 'dashboard';
  if (messageId.includes('-spend-') || messageId.includes('-save-') || messageId.includes('-budget-') ||
      messageId.includes('-bills-') || messageId.includes('-reflect-') || messageId.includes('-cheer-')) {
    return 'insights';
  }
  return 'dashboard';
}
/**
 * Wire delivery/action callbacks so lastSentAt reflects actual sends, not
 * just planned ones. Safe to call repeatedly; installs once. Never throws.
 * onTap fires ONLY on real user taps (action performed), never on silent
 * delivery — so navigation always means intent.
 */
export function installNotificationDeliveryListener(onTap?: (dest: NotificationDestination, messageId: string) => void): void {
  if (deliveryListenerInstalled) return;
  deliveryListenerInstalled = true;
  try {
    const refine = (id: string) => {
      try {
        recordNotificationSent(id, Date.now());
        // Chain the next opportunity after a real delivery.
        void ensureNextNotification();
      } catch {
        // Never break the app from a notification callback.
      }
    };
    void LocalNotifications.addListener('localNotificationActionPerformed', (event: unknown) => {
      const extra = (event as { notification?: { extra?: { nyvessaMessageId?: string } } })?.notification?.extra;
      const id = typeof extra?.nyvessaMessageId === 'string' ? extra.nyvessaMessageId : 'delivered';
      refine(id);
      try {
        onTap?.(destinationForMessage(id), id);
      } catch {
        // Navigation must never break the delivery chain.
      }
    });
    // Silent/dismissed deliveries never fire the action event; without this,
    // lastSentAt stays at planned time and the chain stalls until next launch.
    void LocalNotifications.addListener('localNotificationReceived', (event: unknown) => {
      const extra = (event as { notification?: { extra?: { nyvessaMessageId?: string } } })?.notification?.extra;
      refine(typeof extra?.nyvessaMessageId === 'string' ? extra.nyvessaMessageId : 'delivered');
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
