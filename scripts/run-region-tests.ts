/**
 * Region-first spatial tests (OCR V3): zone mapping, prominence, alignment.
 */
import {
  zoneForY,
  buildLineSpatials,
  alignSpatialsToNormalized,
} from '../src/domain/ocr/regions';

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

  console.log(failed === 0 ? 'All region tests passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
