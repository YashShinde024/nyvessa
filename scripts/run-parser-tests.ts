// Runs the share-parser regression suite in Node with minimal DOM stubs.
// The DB layer touches document/window at import time; the parser pipeline
// itself degrades gracefully when the stubs are inert.

const noop = () => {};
const storage = new Map<string, string>();

(globalThis as Record<string, unknown>).document = {
  addEventListener: noop,
  removeEventListener: noop,
  visibilityState: 'visible',
  title: 'test',
};
(globalThis as Record<string, unknown>).window = {
  addEventListener: noop,
  removeEventListener: noop,
  location: { href: 'http://localhost/', pathname: '/', search: '' },
  history: { replaceState: noop },
};
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
  setItem: (k: string, v: string) => void storage.set(k, v),
  removeItem: (k: string) => void storage.delete(k),
};
(globalThis as Record<string, unknown>).indexedDB = undefined;

async function main() {
  const { runParserTestSuite, formatSuiteSummary } = await import('../src/domain/parser/testRunner');
  const summary = await runParserTestSuite();
  console.log(formatSuiteSummary(summary));
  if (summary.failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Parser regression suite crashed:', err);
  process.exit(1);
});
