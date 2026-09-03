/**
 * Share-pipeline state regression suite (Phase 21).
 *
 * Covers the JS-owned share contracts without Android hardware:
 * - share import overlay state machine (idle→processing→success/error→idle)
 * - statement request queue ordering across multi-item batches
 * - intra-batch duplicate detection at 100+ row scale (real DuplicateDetector)
 * - phone/UTR reference rejection (real referenceExtractor)
 */
import { useShareImportStore } from '../src/store/useShareImportStore';
import { useStatementImportRequestStore } from '../src/store/useStatementImportRequestStore';
import { DuplicateDetector } from '../src/domain/statement/duplicateDetector';
import { extractReferenceNumber } from '../src/domain/parser/referenceExtractor';
import type { NormalizedStatementTransaction, StatementParseResult } from '../src/domain/statement/types';

let failed = 0;
function check(id: string, cond: boolean, detail = '') {
  if (!cond) {
    failed++;
    console.log(`  [FAIL] ${id} ${detail}`);
  } else {
    console.log(`  [PASS] ${id}`);
  }
}

function fakeStatement(id: string): StatementParseResult {
  return {
    success: true,
    fileName: `statement-${id}.pdf`,
    fileType: 'pdf',
    fileSizeBytes: 1234,
    transactions: [
      {
        merchant: `Merchant ${id}`,
        date: '2026-08-18',
        amountPaise: 10000,
        referenceNumber: `REF-${id}`,
      } as unknown as NormalizedStatementTransaction,
    ],
    summary: {} as StatementParseResult['summary'],
  };
}

async function main() {
  console.log('Share overlay state machine:');
  const share = useShareImportStore.getState();
  check('initial-idle', share.status === 'idle');
  share.begin('Shared payment text', 'Reading…');
  check('begin-processing', useShareImportStore.getState().status === 'processing');
  // A second begin (rapid double share) keeps processing visible, not idle.
  share.begin('Shared image', 'Scanning…');
  check('rebegin-stays-processing', useShareImportStore.getState().status === 'processing');
  share.succeed('Ready to review.');
  check('succeed', useShareImportStore.getState().status === 'success');
  share.fail('Something failed.');
  check('fail-overrides', useShareImportStore.getState().status === 'error');
  share.dismiss();
  const idle = useShareImportStore.getState();
  check('dismiss-idle', idle.status === 'idle' && idle.message === '' && idle.source === '');

  console.log('Statement request queue (multi-item batch):');
  const req = useStatementImportRequestStore.getState();
  req.clear();
  req.request(fakeStatement('A'));
  req.request(fakeStatement('B'));
  req.request(fakeStatement('C'));
  const st = useStatementImportRequestStore.getState();
  check('first-pending', st.pendingRequest?.fileName === 'statement-A.pdf');
  check('rest-queued', st.queuedRequests.length === 2);
  const c1 = st.consume();
  check('consume-returns-first', c1?.fileName === 'statement-A.pdf');
  check('consume-advances', useStatementImportRequestStore.getState().pendingRequest?.fileName === 'statement-B.pdf');
  st.consume();
  st.consume();
  const end = useStatementImportRequestStore.getState();
  check('queue-drained', end.pendingRequest === null && end.queuedRequests.length === 0);
  req.clear();

  console.log('Intra-batch duplicates at 120-row scale:');
  const batch: NormalizedStatementTransaction[] = Array.from({ length: 120 }, (_, i) => ({
    merchant: `Vendor ${i % 40}`,
    date: '2026-08-18',
    amountPaise: 5000 + (i % 40) * 100,
    referenceNumber: `BATCH-${i % 40}`,
  }) as unknown as NormalizedStatementTransaction);
  let dups = 0;
  const seen: NormalizedStatementTransaction[] = [];
  const t0 = Date.now();
  for (const cand of batch) {
    const r = DuplicateDetector.evaluate(cand, [], seen);
    if (r.status === 'likely_duplicate') dups++;
    seen.push(cand);
  }
  const ms = Date.now() - t0;
  check('intra-batch-dups-found', dups === 80, `got ${dups}`);
  check('intra-batch-fast', ms < 2000, `${ms}ms`);

  console.log('Phone/UTR reference rejection:');
  const phone = extractReferenceNumber('Ref: 9876543210');
  check('phone-not-high', phone.confidence !== 'high', phone.confidence);
  const utr = extractReferenceNumber('UTR: 412309210192');
  check('utr-high', utr.confidence === 'high' && utr.referenceNumber === '412309210192');

  console.log(failed === 0 ? 'All share tests passed' : `${failed} FAILED`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
