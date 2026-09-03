import {
  NOTIFICATION_MESSAGES,
  NotificationLang,
} from '../src/domain/notifications/messages';
import {
  NOTIF_FIRST_DELAY_MS,
  NOTIF_MIN_GAP_MS,
  appLanguageToNotifLang,
  computeNextFireTime,
  moveOutOfQuietHours,
  pickNextMessage,
  poolFor,
  type NotificationSchedulerState,
} from '../src/domain/notifications/scheduler';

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
  check('pool-total-100', NOTIFICATION_MESSAGES.length === 100, `got ${NOTIFICATION_MESSAGES.length}`);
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
  check('pool-lang-split', en === 40 && hi === 28 && hg === 32, `en=${en} hi=${hi} hg=${hg}`);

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

  // Due at 23:30 → pushed to 07:05 (quiet hours)
  const night: NotificationSchedulerState = { installedAt: 0, lastSentAt: dayAt(23, 30) - 10 * 3600 * 1000, usedIds: [], enabled: true };
  const nightFire = computeNextFireTime(night, dayAt(23, 30), () => 0);
  const nightDate = nightFire === null ? null : new Date(nightFire);
  check('quiet-hours-defer', nightDate !== null && nightDate.getHours() === 7 && nightDate.getMinutes() === 5, `got ${nightDate}`);

  // moveOutOfQuietHours: 23:00 → next 07:05; 15:00 unchanged
  const moved = new Date(moveOutOfQuietHours(dayAt(23)));
  check('move-quiet', moved.getHours() === 7 && moved.getMinutes() === 5, `got ${moved}`);
  check('move-daytime', moveOutOfQuietHours(dayAt(15)) === dayAt(15));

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

  console.log(failed === 0 ? 'All notification tests passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
