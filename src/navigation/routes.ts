/**
 * NYVESSA 0.6 navigation — real route stack, not activeTab + conditional render.
 * Root destinations: home | journal | capture | insights | vault.
 * Secondary destinations push on top; sheets present above routes.
 */
export type RootRoute = 'home' | 'journal' | 'capture' | 'insights' | 'vault';

export type SecondaryRoute =
  | 'TransactionDetail'
  | 'MoneyStory'
  | 'MoneyTimeline'
  | 'MonthlyReplay'
  | 'FinancialHealth'
  | 'AccountDetail'
  | 'AccountsHub'
  | 'BudgetDetail'
  | 'ManualCompose'
  | 'OCRScanner'
  | 'OCRReview'
  | 'Search'
  | 'Filter'
  | 'PDFReport'
  | 'BackupRestore'
  | 'Profile'
  | 'SettingsSection';

export interface RouteEntry {
  key: string;
  name: RootRoute | SecondaryRoute;
  params?: Record<string, string>;
}

export interface SheetEntry {
  key: string;
  name: string;
  params?: Record<string, string>;
}

export interface NavigationState {
  /** Active root tab (bottom nav). */
  root: RootRoute;
  /** Stack of secondary routes above the root. Empty = on root. */
  stack: RouteEntry[];
  /** Modal sheets (top sheet dismisses first on Android Back). */
  sheets: SheetEntry[];
}

export const ROOT_ROUTES: RootRoute[] = ['home', 'journal', 'capture', 'insights', 'vault'];

/** Back-compat: legacy activeTab ids → root routes. Single definition (0.6.3). */
export function legacyTabToRoot(tab: string): RootRoute {
  if (tab === 'dashboard') return 'home';
  if (tab === 'transactions') return 'journal';
  if (tab === 'settings') return 'vault';
  if (tab === 'capture' || tab === 'insights') return tab;
  return 'home';
}

let keySeq = 0;
export function routeKey(name: string): string {
  keySeq += 1;
  return `${name}:${Date.now().toString(36)}:${keySeq}`;
}

/** Deep-link table: nyvessa://<path> → route. */
export function deepLink(path: string): RouteEntry | null {
  const clean = (path || '').replace(/^nyvessa:\/\//, '').replace(/^\//, '');
  const [name, query] = clean.split('?');
  const params: Record<string, string> = {};
  if (query) {
    for (const part of query.split('&')) {
      const [k, v] = part.split('=');
      if (k) params[decodeURIComponent(k)] = decodeURIComponent(v || '');
    }
  }
  const all: Array<RootRoute | SecondaryRoute> = [...ROOT_ROUTES, 'TransactionDetail', 'MoneyStory', 'MoneyTimeline', 'MonthlyReplay', 'FinancialHealth', 'AccountDetail', 'AccountsHub', 'BudgetDetail', 'ManualCompose', 'OCRScanner', 'OCRReview', 'Search', 'Filter', 'PDFReport', 'BackupRestore', 'Profile', 'SettingsSection'];
  const found = all.find((r) => r.toLowerCase() === name.toLowerCase());
  if (!found) return null;
  return { key: routeKey(found), name: found, params };
}
