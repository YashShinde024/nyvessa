/**
 * Phase 2.6 — Dark-screenshot OCR test fixtures.
 *
 * Simulated OCR text recovered from dark-mode payment/banking screenshots
 * (black UPI apps, dark PhonePe/GPay-like screens, dark card statements).
 * Each fixture exercises the full dark pipeline: luminance-mode detection
 * (analyzeImageMode on the generated image), native multi-pass candidates
 * (original → contrast → inversion), and financial field extraction.
 */

export interface DarkScreenshotFixture {
  id: string;
  name: string;
  /** Simulated on-device OCR text recovered from the dark screenshot. */
  ocrText: string;
  /** Background/text colors used to render the synthetic dark image. */
  render: { bg: string; fg: string; accent?: string };
  expected: {
    amount: number;
    merchant: string;
    type: 'expense' | 'income' | 'transfer';
  };
}

export const DARK_SCREENSHOT_FIXTURES: DarkScreenshotFixture[] = [
  {
    id: 'dark_gpay_black',
    name: 'Black GPay-like · white text',
    ocrText:
      'Payment successful\n₹420.00\nPaid to Chai Point\nUPI transaction ID: 423910284729\n18 Aug 2026, 8:42 PM\nBank: HDFC Bank',
    render: { bg: '#0B0D12', fg: '#F5F8FE' },
    expected: { amount: 420, merchant: 'Chai Point', type: 'expense' },
  },
  {
    id: 'dark_phonepe_grey_text',
    name: 'Dark PhonePe-like · grey text',
    ocrText:
      'Transaction Successful\nPaid ₹185 to Uber India Systems\nTxn ID: T260817204512390\n17 Aug 2026, 09:15 PM',
    render: { bg: '#111827', fg: '#9CA3AF' },
    expected: { amount: 185, merchant: 'Uber India Systems', type: 'expense' },
  },
  {
    id: 'dark_bank_green_accent',
    name: 'Dark bank · green accent confirmation',
    ocrText:
      'Paid Successfully\nAmount ₹1,179\nTo Airtel Fibernet\nUPI Ref: 981245712039\nTime: 17 Aug, 04:10 PM',
    render: { bg: '#0C1210', fg: '#E5E7EB', accent: '#10B981' },
    expected: { amount: 1179, merchant: 'Airtel Fibernet', type: 'expense' },
  },
  {
    id: 'dark_multiple_amounts',
    name: 'Dark mode · multiple amounts (amounts + fee)',
    ocrText:
      'Payment Successful\nTotal ₹349.00\nConvenience fee ₹2.00\nPaid to Swiggy Limited\nUPI Ref: 423910001122\n18 Aug 2026',
    render: { bg: '#000000', fg: '#FFFFFF' },
    expected: { amount: 349, merchant: 'Swiggy Limited', type: 'expense' },
  },
  {
    id: 'dark_credit_card',
    name: 'Dark credit-card app screen',
    ocrText:
      'Payment Done\n₹5,000 paid to HDFC Credit Card\nFrom SBI A/c **9102\nTxn Ref: 891240981203\n02 Sep 2026, 11:20 AM',
    render: { bg: '#101014', fg: '#E8E8EC' },
    expected: { amount: 5000, merchant: 'HDFC Credit Card', type: 'expense' },
  },
  {
    id: 'dark_income_receipt',
    name: 'Dark mode · money received',
    ocrText:
      'Money received\n₹12,000\nReceived from Acme Corp Technologies\nUPI Ref: 421098471203\n10 Aug 2026, 9:05 AM',
    render: { bg: '#0A0A0A', fg: '#F0F0F0' },
    expected: { amount: 12000, merchant: 'Acme Corp Technologies', type: 'income' },
  },
];

/**
 * Renders a fixture's OCR text into a synthetic dark screenshot for the
 * luminance-mode detector and the native candidate ladder. Deterministic —
 * same input always yields the same image, so results are reproducible.
 */
export function renderDarkFixtureImage(fixture: DarkScreenshotFixture, maxDim = 720): Promise<Blob> {
  const lines = fixture.ocrText.split('\n');
  const width = 720;
  const height = Math.max(720, lines.length * 72 + 160);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.fillStyle = fixture.render.bg;
  ctx.fillRect(0, 0, width, height);

  // Dark-UI card band to simulate a payment confirmation card.
  ctx.fillStyle = fixture.render.accent ?? 'rgba(255,255,255,0.06)';
  ctx.globalAlpha = fixture.render.accent ? 0.18 : 1;
  ctx.fillRect(40, 40, width - 80, 150);
  ctx.globalAlpha = 1;

  ctx.fillStyle = fixture.render.fg;
  ctx.font = '600 34px "Plus Jakarta Sans", sans-serif';
  lines.forEach((line, i) => {
    ctx.fillText(line, 48, 130 + i * 72);
  });

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Render failed'))),
      'image/png',
      0.95
    );
  });
}

/** True when the fixture text should classify as a payment screenshot. */
export function fixtureExpectsPaymentScreenshot(fixture: DarkScreenshotFixture): boolean {
  return /successful|successful|paid|received|payment done/i.test(fixture.ocrText);
}
