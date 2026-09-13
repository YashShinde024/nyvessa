/**
 * Test-only Node loader: emulates Vite `?url` asset imports for tsx stress suites.
 * `import x from 'file.wasm?url'` resolves to a JS module default-exporting
 * the file URL string. Production bundle behavior is untouched.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  const q = specifier.lastIndexOf('?url');
  if (q > 0) {
    const bare = specifier.slice(0, q);
    // Resolve the underlying asset ourselves (package subpath or relative),
    // then re-attach the query so `load` can emulate Vite `?url` semantics.
    try {
      const req = createRequire(context.parentURL);
      const p = req.resolve(bare);
      return { url: `${pathToFileURL(p).href}?url`, shortCircuit: true };
    } catch {
      // fall through to default handling
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.includes('?url')) {
    const fileUrl = url.split('?')[0];
    return {
      format: 'module',
      source: `export default ${JSON.stringify(fileUrl)};`,
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
