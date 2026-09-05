/**
 * Settings + Onboarding 2.0 regression suite (headless, runs with tsx).
 * Covers pure rules only — no React rendering, no device needed.
 */
import {
  ONBOARDING_TOTAL_STEPS,
  ONBOARDING_SKIPPABLE_STEPS,
  advanceGate,
  isSkippable,
  clampStep,
  parseDraft,
} from '../src/domain/onboarding/onboardingFlow';
import {
  contrastRatio,
  validateThemeContrast,
  resolveTheme,
  DEFAULT_CUSTOM_THEME,
} from '../src/styles/themeManager';

let failed = 0;
let passed = 0;

function check(id: string, ok: boolean, detail = '') {
  if (ok) {
    passed++;
    console.log(`  [PASS] ${id}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed++;
    console.log(`  [FAIL] ${id}${detail ? ` — ${detail}` : ''}`);
  }
}

function flowSuite() {
  console.log('Onboarding-flow Suite:');
  check('total_steps_15', ONBOARDING_TOTAL_STEPS === 15);
  check('story_not_skippable_1', !isSkippable(1));
  check('story_not_skippable_5', !isSkippable(5));
  check('profile_not_skippable_6', !isSkippable(6));
  check('pfp_skippable_7', isSkippable(7));
  check('currency_not_skippable_8', !isSkippable(8));
  check('balance_skippable_9', isSkippable(9));
  check('account_skippable_10', isSkippable(10));
  check('security_skippable_11', isSkippable(11));
  check('permissions_skippable_12', isSkippable(12));
  check('notifications_skippable_13', isSkippable(13));
  check('terms_not_skippable_14', !isSkippable(14));
  check('ready_not_skippable_15', !isSkippable(15));
  check('skippable_set_size', ONBOARDING_SKIPPABLE_STEPS.size === 6);

  check('name_gate_blocks', advanceGate(6, { name: '   ', termsAccepted: false }).ok === false);
  check(
    'name_gate_reason',
    advanceGate(6, { name: '', termsAccepted: false }).reason === 'name-required'
  );
  check('name_gate_passes', advanceGate(6, { name: 'Yash', termsAccepted: false }).ok === true);
  check('terms_gate_blocks', advanceGate(14, { name: 'Yash', termsAccepted: false }).ok === false);
  check(
    'terms_gate_reason',
    advanceGate(14, { name: 'Yash', termsAccepted: false }).reason === 'terms-required'
  );
  check('terms_gate_passes', advanceGate(14, { name: 'Yash', termsAccepted: true }).ok === true);
  check('story_advances', advanceGate(3, { name: '', termsAccepted: false }).ok === true);

  check('clamp_low', clampStep(0) === 1);
  check('clamp_high', clampStep(99) === 15);
  check('clamp_nan', clampStep(Number.NaN) === 1);
  check('clamp_string', clampStep('7' as unknown as number) === 1);
  check('clamp_valid', clampStep(9) === 9);

  check('draft_null', Object.keys(parseDraft(null)).length === 0);
  check('draft_corrupt', Object.keys(parseDraft('{nope')).length === 0);
  check('draft_array', Object.keys(parseDraft('[1,2]')).length === 0);
  const good = parseDraft('{"step":9,"name":"Yash"}');
  check('draft_good', good.step === 9 && good.name === 'Yash');
}

function contrastSuite() {
  console.log('Theme-contrast Suite:');
  const bw = contrastRatio('#000000', '#FFFFFF');
  check('black_white_21', bw !== null && Math.abs(bw - 21) < 0.01, `got=${bw}`);
  const same = contrastRatio('#888888', '#888888');
  check('same_color_1', same !== null && Math.abs(same - 1) < 0.01, `got=${same}`);
  check('invalid_null', contrastRatio('nope', '#FFFFFF') === null);
  check('short_hex', contrastRatio('#fff', '#000') !== null && Math.abs((contrastRatio('#fff', '#000') as number) - 21) < 0.01);

  const ivoryIssues = validateThemeContrast(resolveTheme('ivory', DEFAULT_CUSTOM_THEME));
  check('ivory_readable', ivoryIssues.length === 0, `issues=${JSON.stringify(ivoryIssues)}`);
  const auroraIssues = validateThemeContrast(resolveTheme('aurora', DEFAULT_CUSTOM_THEME));
  check('aurora_readable', auroraIssues.length === 0, `issues=${JSON.stringify(auroraIssues)}`);
  const bad = validateThemeContrast({
    ...resolveTheme('ivory', DEFAULT_CUSTOM_THEME),
    textPrimary: '#777777',
    bgCanvas: '#888888',
  });
  check('low_contrast_flagged', bad.length > 0 && bad[0].pair === 'text/canvas');
}

async function main() {
  flowSuite();
  contrastSuite();
  console.log(failed === 0 ? `All settings/onboarding suites passed (${passed} checks)` : `${failed} FAILED (${passed} passed)`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
