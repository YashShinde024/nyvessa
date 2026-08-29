import { runOcrTestSuite, formatSuiteSummary } from '../src/domain/ocr/testRunner';

async function main() {
  const summary = await runOcrTestSuite();
  console.log(formatSuiteSummary(summary));
  if (summary.failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Test suite crashed:', err);
  process.exit(1);
});
