/**
 * Region-first spatial tests (OCR V3 + Round 2 pipeline): zone mapping,
 * prominence, alignment, region detection, preprocessing plans, direction
 * weighting, field location, engine catalog.
 */
import {
  zoneForY,
  buildLineSpatials,
  alignSpatialsToNormalized,
} from '../src/domain/ocr/regions';
import {
  detectRegions,
  regionText,
  selectPreprocessing,
  planPreprocessing,
  locateFieldRegion,
  reasonDirectionWithRegions,
  regionHint,
} from '../src/domain/ocr/regionPipeline';
import { ENGINE_CATALOG, describeEngines } from '../src/domain/ocr/engineAdapter';

let failed = 0;
function check(id: string, cond: boolean, detail = '') {
  if (!cond) {
    failed++;
    console.log(`  [FAIL] ${id} ${detail}`);
  } else {
    console.log(`  [PASS] ${id}`);
  }
}

async function main() {
  console.log('Zone mapping:');
  check('top', zoneForY(0.1) === 'TOP');
  check('upper', zoneForY(0.3) === 'UPPER');
  check('center', zoneForY(0.5) === 'CENTER');
  check('lower', zoneForY(0.7) === 'LOWER');
  check('bottom', zoneForY(0.9) === 'BOTTOM');
  check('boundary-022', zoneForY(0.22) === 'UPPER');

  console.log('Prominence + centering:');
  const lines = [
    { text: 'Header', x0: 0, x1: 1, y0: 0.0, y1: 0.05 },
    { text: '₹1,299.00', x0: 0.3, x1: 0.7, y0: 0.45, y1: 0.55 },
    { text: 'Paid to X', x0: 0.1, x1: 0.9, y0: 0.6, y1: 0.65 },
    { text: 'Nav', x0: 0, x1: 1, y0: 0.9, y1: 0.95 },
  ];
  const sp = buildLineSpatials(lines);
  check('hero-prominent', sp[1].prominence > sp[0].prominence, `hero=${sp[1].prominence} header=${sp[0].prominence}`);
  check('hero-centered', sp[1].centered === true);
  check('hero-center-zone', sp[1].zone === 'CENTER');
  check('nav-bottom-zone', sp[3].zone === 'BOTTOM');

  console.log('Alignment:');
  const raw = 'Payment successful\n₹1,299.00\nPaid to XYZ\nUPI Ref 123';
  const docLines = [
    { text: 'Payment successful', x0: 0, x1: 1, y0: 0.05, y1: 0.1 },
    { text: '₹1,299.00', x0: 0.3, x1: 0.7, y0: 0.45, y1: 0.55 },
    { text: 'Paid to XYZ', x0: 0.1, x1: 0.9, y0: 0.6, y1: 0.65 },
    { text: 'UPI Ref 123', x0: 0.1, x1: 0.9, y0: 0.75, y1: 0.8 },
  ];
  const aligned = alignSpatialsToNormalized(raw, ['Payment successful', '₹1,299.00', 'Paid to XYZ', 'UPI Ref 123'], docLines);
  check('positional-count', aligned.length === 4);
  check('positional-zone', aligned[1]?.zone === 'CENTER' && aligned[1]?.centered === true);
  const empty = alignSpatialsToNormalized(raw, ['a'], []);
  check('empty-doclines-null', empty[0] === null);
  const stitched = alignSpatialsToNormalized(raw, ['Paid to XYZ\nUPI Ref 123'], docLines);
  check('stitched-maps', stitched[0] !== null);

  console.log('Region detection (UPI dark screenshot):');
  const plan = detectRegions(docLines);
  const byText = new Map(plan.assignments.map((a) => [a.text, a.region]));
  check('amount-region', byText.get('₹1,299.00') === 'amount', `got ${byText.get('₹1,299.00')}`);
  check('counterparty-region', byText.get('Paid to XYZ') === 'counterparty', `got ${byText.get('Paid to XYZ')}`);
  check('reference-region', byText.get('UPI Ref 123') === 'reference', `got ${byText.get('UPI Ref 123')}`);
  check('status-region', byText.get('Payment successful') === 'status', `got ${byText.get('Payment successful')}`);
  check('payment-screen', plan.looksLikePaymentScreen === true);
  check('region-text', regionText(plan, 'counterparty').includes('Paid to XYZ'));

  console.log('Region detection (paper receipt):');
  const receiptBoxes = [
    { text: 'SHARMA STORES', x0: 0.1, x1: 0.9, y0: 0.02, y1: 0.07 },
    { text: 'Milk 2L 110.00', x0: 0.05, x1: 0.95, y0: 0.3, y1: 0.35 },
    { text: 'Subtotal 110.00', x0: 0.05, x1: 0.95, y0: 0.6, y1: 0.65 },
    { text: 'GST 5% 5.50', x0: 0.05, x1: 0.95, y0: 0.66, y1: 0.7 },
    { text: 'Total ₹115.50', x0: 0.2, x1: 0.8, y0: 0.72, y1: 0.8 },
  ];
  const rplan = detectRegions(receiptBoxes);
  const rmap = new Map(rplan.assignments.map((a) => [a.text, a.region]));
  check('receipt-total-amount', rmap.get('Total ₹115.50') === 'amount', `got ${rmap.get('Total ₹115.50')}`);
  check('receipt-breakdown', rmap.get('Subtotal 110.00') === 'breakdown' && rmap.get('GST 5% 5.50') === 'breakdown');
  check('receipt-not-payment-screen', rplan.looksLikePaymentScreen === false);

  console.log('Preprocessing plans (bounded, evidence-driven):');
  const dark = selectPreprocessing('amount', { meanLuminance: 40, darkPixelRatio: 0.8, brightPixelRatio: 0.1, contrast: 0.5 });
  check('dark-variants', dark.polarity === 'dark-bg-light-text' && dark.variants[0] === 'original' && dark.variants.length <= 3, JSON.stringify(dark));
  check('dark-no-blind-invert', !dark.variants.includes('inverted-threshold'));
  const darkColor = selectPreprocessing('amount', { meanLuminance: 50, darkPixelRatio: 0.7, brightPixelRatio: 0.08, contrast: 0.4, coloredText: true });
  check('dark-colored-isolation', darkColor.variants.includes('luminance-isolated'));
  const light = selectPreprocessing('counterparty', { meanLuminance: 220, darkPixelRatio: 0.02, brightPixelRatio: 0.9, contrast: 0.7 });
  check('light-path', light.polarity === 'light-bg-dark-text' && light.variants.length <= 2);
  const lowc = selectPreprocessing('reference', { meanLuminance: 150, darkPixelRatio: 0.2, brightPixelRatio: 0.3, contrast: 0.1 });
  check('low-contrast-path', lowc.polarity === 'low-contrast' && lowc.variants.length <= 3);
  const plans = planPreprocessing(plan);
  check('plan-bounded', plans.every((p) => p.variants.length <= 3 && p.variants[0] === 'original'));
  check('plan-skips-chrome', plans.every((p) => p.region !== 'header' && p.region !== 'footer'));

  console.log('Direction (actor regions decide; generic words never flip):');
  const dExp = reasonDirectionWithRegions('Payment successful\n₹1,299.00\nPaid to XYZ\nUPI Ref 123', plan);
  check('expense-actor', dExp.direction === 'expense', JSON.stringify(dExp.direction));
  const incBoxes = [
    { text: 'Payment received', x0: 0.1, x1: 0.9, y0: 0.05, y1: 0.1 },
    { text: '₹5,000.00', x0: 0.3, x1: 0.7, y0: 0.45, y1: 0.55 },
    { text: 'Received from Priya', x0: 0.1, x1: 0.9, y0: 0.6, y1: 0.65 },
  ];
  const iplan = detectRegions(incBoxes);
  const dInc = reasonDirectionWithRegions('Payment received\n₹5,000.00\nReceived from Priya', iplan);
  check('income-actor', dInc.direction === 'income', JSON.stringify(dInc.direction));
  // Generic success alone → unknown, never expense.
  const genBoxes = [{ text: 'SUCCESS', x0: 0.3, x1: 0.7, y0: 0.4, y1: 0.5 }];
  const gplan = detectRegions(genBoxes);
  const dGen = reasonDirectionWithRegions('SUCCESS', gplan);
  check('generic-unknown', dGen.direction === 'unknown', JSON.stringify(dGen.direction));

  console.log('Field location + hints:');
  check('locate-amount', locateFieldRegion(plan, '1299')?.region === 'amount');
  check('locate-merchant', locateFieldRegion(plan, 'XYZ')?.region === 'counterparty');
  check('locate-missing', locateFieldRegion(plan, 'zzz-no-match-zzz') === null);
  check('hint-amount', (regionHint('amount', 'CENTER') || '').includes('amount area'));
  check('hint-null', regionHint(null, null) === null && regionHint('body', 'CENTER') === null);

  console.log('Engine catalog (offline-only):');
  check('catalog-offline', ENGINE_CATALOG.every((e) => e.offline === true));
  check('catalog-primary', ENGINE_CATALOG.some((e) => e.id === 'mlkit' && e.role === 'primary'));
  check('catalog-no-download', ENGINE_CATALOG.every((e) => e.bundledModel || e.id === 'paddle'));
  check('describe-count', describeEngines().length === ENGINE_CATALOG.length);

  console.log(failed === 0 ? 'All region tests passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
