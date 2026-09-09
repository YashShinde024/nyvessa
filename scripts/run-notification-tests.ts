import {
  NOTIFICATION_MESSAGES,
  NotificationLang,
} from '../src/domain/notifications/messages';
import {
  NOTIF_FIRST_DELAY_MS,
  NOTIF_MIN_GAP_MS,
  NOTIF_DAILY_CAP,
  appLanguageToNotifLang,
  computeNextFireTime,
  pickNextMessage,
  poolFor,
  sentToday,
  saveSchedulerState,
  loadSchedulerState,
  ensureNextNotification,
  recordNotificationSent,
  setReminderTime,
  setNotificationCategory,
  getNotificationPreferences,
  type NotificationSchedulerState,
} from '../src/domain/notifications/scheduler';

// Minimal localStorage polyfill: readout of what the scheduler persisted.
const memStore = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => (memStore.has(k) ? memStore.get(k)! : null),
  setItem: (k: string, v: string) => void memStore.set(k, String(v)),
  removeItem: (k: string) => void memStore.delete(k),
  clear: () => memStore.clear(),
  key: (i: number) => [...memStore.keys()][i] ?? null,
  get length() {
    return memStore.size;
  },
} as Storage;

function todayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let failed = 0;
function check(id: string, cond: boolean, detail = '') {
  if (!cond) {
    failed++;
    console.log(`  [FAIL] ${id} ${detail}`);
  } else {
    console.log(`  [PASS] ${id}`);
  }
}

function dayAt(hour: number, min = 0): number {
  const d = new Date();
  d.setHours(hour, min, 0, 0);
  return d.getTime();
}

async function main() {
  console.log('Pool Suite:');
  check('pool-total-300', NOTIFICATION_MESSAGES.length === 300, `got ${NOTIFICATION_MESSAGES.length}`);
  const ids = new Set(NOTIFICATION_MESSAGES.map((m) => m.id));
  check('pool-unique-ids', ids.size === NOTIFICATION_MESSAGES.length, `unique ${ids.size}`);
  check(
    'pool-fields',
    NOTIFICATION_MESSAGES.every((m) => m.title.trim().length > 0 && m.body.trim().length > 3 && m.body.length <= 180)
  );
  const bodies = new Set(NOTIFICATION_MESSAGES.map((m) => `${m.title} ${m.body}`.toLowerCase()));
  check('pool-unique-text', bodies.size === NOTIFICATION_MESSAGES.length);
  const cats = new Set(NOTIFICATION_MESSAGES.map((m) => m.category));
  check('pool-categories-8', cats.size === 8, `got ${cats.size}`);
  const en = poolFor('en').length;
  const hi = poolFor('hi').length;
  const hg = poolFor('hinglish').length;
  console.log(`  counts: en=${en} hi=${hi} hinglish=${hg}`);
  check('pool-lang-split', en === 120 && hi === 90 && hg === 90, `en=${en} hi=${hi} hg=${hg}`);

  console.log('Language mapping:');
  check('lang-en', appLanguageToNotifLang('en') === 'en');
  check('lang-hi', appLanguageToNotifLang('hi') === 'hi');
  check('lang-mr-hinglish', appLanguageToNotifLang('mr') === 'hinglish');
  check('lang-undef-hinglish', appLanguageToNotifLang(undefined) === 'hinglish');

  console.log('Scheduler rules:');
  const disabled: NotificationSchedulerState = { installedAt: 0, lastSentAt: null, usedIds: [], enabled: false };
  check('disabled-null', computeNextFireTime(disabled, Date.now(), () => 0) === null);

  // Fresh install 1h ago at 10:00 → must wait (no immediate spam)
  const freshBase: NotificationSchedulerState = {
    installedAt: dayAt(10) - 60 * 60 * 1000,
    lastSentAt: null,
    usedIds: [],
    enabled: true,
  };
  const freshFire = computeNextFireTime({ ...freshBase, installedAt: dayAt(10) - 60 * 60 * 1000 }, dayAt(10), () => 0);
  check('fresh-install-delayed', freshFire !== null && freshFire >= freshBase.installedAt + NOTIF_FIRST_DELAY_MS, `got ${freshFire}`);

  // Sent 2h ago → must respect 6h gap
  const recent: NotificationSchedulerState = { installedAt: 0, lastSentAt: dayAt(10) - 2 * 3600 * 1000, usedIds: [], enabled: true };
  const recentFire = computeNextFireTime(recent, dayAt(10), () => 0);
  check('six-hour-gap', recentFire !== null && recentFire >= recent.lastSentAt! + NOTIF_MIN_GAP_MS, `got ${recentFire}`);

  // Sent 10h ago, now 15:00 daytime → due immediately
  const due: NotificationSchedulerState = { installedAt: 0, lastSentAt: dayAt(15) - 10 * 3600 * 1000, usedIds: [], enabled: true };
  check('due-now-daytime', computeNextFireTime(due, dayAt(15), () => 0) === dayAt(15));

  // Due at 23:30 late-night → fires immediately (no night suppression)
  const night: NotificationSchedulerState = { installedAt: 0, lastSentAt: dayAt(23, 30) - 10 * 3600 * 1000, usedIds: [], enabled: true };
  check('late-night-fires', computeNextFireTime(night, dayAt(23, 30), () => 0) === dayAt(23, 30));

  // Due at 03:00 → fires immediately (no night suppression)
  const dawn: NotificationSchedulerState = { installedAt: 0, lastSentAt: dayAt(3) - 10 * 3600 * 1000, usedIds: [], enabled: true };
  check('early-morning-fires', computeNextFireTime(dawn, dayAt(3), () => 0) === dayAt(3));

  console.log('Reminder-time preference Suite:');
  memStore.clear();
  setReminderTime('21:30', dayAt(15));
  check('reminder-pref-saved', getNotificationPreferences(dayAt(15)).reminderTime === '21:30');
  // Due now 15:00 with pref 21:30 later today → waits for 21:30.
  const prefDue: NotificationSchedulerState = {
    ...loadSchedulerState(dayAt(15)),
    installedAt: 0,
    lastSentAt: dayAt(15) - 10 * 3600 * 1000,
  };
  const prefFire = computeNextFireTime(prefDue, dayAt(15), () => 0);
  check('reminder-pref-honored', (() => {
    if (prefFire === null) return false;
    const d = new Date(prefFire);
    return d.getHours() === 21 && d.getMinutes() === 30;
  })(), `got ${prefFire}`);
  // Past-today pref → fires now.
  setReminderTime('09:00', dayAt(15));
  const pastPref: NotificationSchedulerState = {
    ...loadSchedulerState(dayAt(15)),
    installedAt: 0,
    lastSentAt: dayAt(15) - 10 * 3600 * 1000,
  };
  check('reminder-past-fires-now', computeNextFireTime(pastPref, dayAt(15), () => 0) === dayAt(15));
  // Invalid pref → ignored (fires now).
  setReminderTime('99:99', dayAt(15));
  check('reminder-invalid-ignored', getNotificationPreferences(dayAt(15)).reminderTime === null);
  // Category off → null (explicit user control, not time suppression).
  memStore.clear();
  setNotificationCategory('dailyReminder', false, dayAt(15));
  const catOff: NotificationSchedulerState = { ...loadSchedulerState(dayAt(15)), installedAt: 0, lastSentAt: dayAt(3) - 10 * 3600 * 1000 };
  check('category-off-blocks', computeNextFireTime(catOff, dayAt(15), () => 0) === null);
  check('category-defaults-on', (() => {
    memStore.clear();
    const p = getNotificationPreferences(dayAt(15));
    return p.categories.dailyReminder && p.categories.insights && p.categories.monthlyReplay && p.categories.security;
  })());

  console.log('No-repeat Suite:');
  const lang: NotificationLang = 'en';
  const poolSize = poolFor(lang).length;
  let used: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < poolSize; i++) {
    const r = pickNextMessage(lang, used, () => 0);
    used = r.usedIds;
    seen.add(r.message.id);
  }
  check('exhausts-pool', seen.size === poolSize, `seen ${seen.size}/${poolSize}`);
  const after = pickNextMessage(lang, used, () => 0);
  check('resets-after-exhaustion', after.usedIds.length === 1, `usedIds ${after.usedIds.length}`);

  console.log('Daily-cap Suite:');
  const capped: NotificationSchedulerState = {
    installedAt: 0,
    lastSentAt: dayAt(15) - 10 * 3600 * 1000,
    usedIds: [],
    enabled: true,
    sentDay: `${new Date(dayAt(15)).getFullYear()}-${String(new Date(dayAt(15)).getMonth() + 1).padStart(2, '0')}-${String(new Date(dayAt(15)).getDate()).padStart(2, '0')}`,
    sentCount: NOTIF_DAILY_CAP,
  };
  check('daily-cap-blocks', computeNextFireTime(capped, dayAt(15), () => 0) === null);
  check('sent-today', sentToday(capped, dayAt(15)) === NOTIF_DAILY_CAP);

  console.log('Schedule-then-persist Suite (v0.3 fix):');
  // Failure path: permission unavailable in Node → schedule() never runs →
  // NOTHING may be persisted (no consumed IDs, no advanced counters).
  const seed: NotificationSchedulerState = {
    installedAt: dayAt(10) - 30 * 3600 * 1000,
    lastSentAt: null,
    usedIds: [],
    enabled: true,
  };
  saveSchedulerState(seed);
  const r = await ensureNextNotification({ now: dayAt(15, 30) });
  check('failure-not-scheduled', r.scheduled === false, JSON.stringify(r));
  const afterFail = loadSchedulerState(dayAt(15, 30));
  check('failure-no-id-consumed', afterFail.usedIds.length === 0, JSON.stringify(afterFail.usedIds));
  check('failure-no-gap-advance', afterFail.lastSentAt === null);
  check('failure-no-count-advance', (afterFail.sentCount ?? 0) === 0);

  // Delivery callback must not double-count the daily cap.
  const seeded: NotificationSchedulerState = {
    installedAt: 0,
    lastSentAt: dayAt(15) - 3600 * 1000,
    usedIds: ['en-spend-01'],
    enabled: true,
    sentDay: todayKey(dayAt(15)),
    sentCount: 2,
  };
  saveSchedulerState(seeded);
  recordNotificationSent('en-spend-02', dayAt(15));
  const afterDelivery = loadSchedulerState(dayAt(15));
  check('delivery-no-double-count', afterDelivery.sentCount === 2, `got ${afterDelivery.sentCount}`);
  check('delivery-keeps-history', afterDelivery.usedIds.includes('en-spend-02'));
  check('delivery-idempotent', (() => {
    recordNotificationSent('en-spend-02', dayAt(15));
    return loadSchedulerState(dayAt(15)).usedIds.filter((x) => x === 'en-spend-02').length === 1;
  })());

  // Concurrent ensureNextNotification calls share one flight.
  const p1 = ensureNextNotification({ now: dayAt(15, 30) });
  const p2 = ensureNextNotification({ now: dayAt(15, 30) });
  check('single-flight', p1 === p2);
  await Promise.all([p1, p2]);
  check('single-flight-settles', true);

  console.log(failed === 0 ? 'All notification tests passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
