import { runDocumentTests, formatDocumentResults } from '../src/domain/document/testRunner';

async function main() {
  const { results, allPassed } = runDocumentTests();
  console.log(formatDocumentResults(results));
  if (!allPassed) process.exit(1);
}

main().catch((err) => {
  console.error('Document test suite crashed:', err);
  process.exit(1);
});
