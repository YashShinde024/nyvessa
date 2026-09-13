import { create } from 'zustand';
import type { NavigationState, RootRoute, RouteEntry, SheetEntry } from './routes';
import { ROOT_ROUTES, routeKey } from './routes';

/** Re-exported from routes.ts — one definition, stable import path for App. */
export { legacyTabToRoot } from './routes';

interface NavigationActions {
  goRoot: (root: RootRoute) => void;
  push: (name: RouteEntry['name'], params?: Record<string, string>) => void;
  pop: () => boolean;
  replace: (name: RouteEntry['name'], params?: Record<string, string>) => void;
  presentSheet: (name: string, params?: Record<string, string>) => void;
  dismissSheet: () => boolean;
  dismissAllSheets: () => void;
  reset: (root?: RootRoute) => void;
  deepLinkTo: (entry: RouteEntry) => void;
  /** Android Back cascade: sheet → nested route → root tab → false (exit). */
  goBack: () => boolean;
  currentRoute: () => RouteEntry | { key: string; name: RootRoute; params?: Record<string, string> };
}

type Store = NavigationState & NavigationActions;

const initial: NavigationState = { root: 'home', stack: [], sheets: [] };

function isRoot(name: string): name is RootRoute {
  return (ROOT_ROUTES as string[]).includes(name);
}

export const useNavigationStore = create<Store>((set, get) => ({
  ...initial,

  goRoot: (root) => set({ root, stack: [] }),

  push: (name, params) => {
    if (isRoot(name as string)) {
      set({ root: name as RootRoute, stack: [] });
      return;
    }
    const entry: RouteEntry = { key: routeKey(name), name: name as RouteEntry['name'], params };
    set((s) => ({ stack: [...s.stack, entry] }));
  },

  pop: () => {
    const { stack } = get();
    if (stack.length === 0) return false;
    set({ stack: stack.slice(0, -1) });
    return true;
  },

  replace: (name, params) => {
    if (isRoot(name as string)) {
      set({ root: name as RootRoute, stack: [] });
      return;
    }
    const entry: RouteEntry = { key: routeKey(name), name: name as RouteEntry['name'], params };
    set((s) => ({ stack: s.stack.length === 0 ? [entry] : [...s.stack.slice(0, -1), entry] }));
  },

  presentSheet: (name, params) => {
    const sheet: SheetEntry = { key: routeKey(`sheet:${name}`), name, params };
    set((s) => ({ sheets: [...s.sheets, sheet] }));
  },

  dismissSheet: () => {
    const { sheets } = get();
    if (sheets.length === 0) return false;
    set({ sheets: sheets.slice(0, -1) });
    return true;
  },

  dismissAllSheets: () => set({ sheets: [] }),

  reset: (root = 'home') => set({ root, stack: [], sheets: [] }),

  deepLinkTo: (entry) => {
    if (isRoot(entry.name as string)) {
      set({ root: entry.name as RootRoute, stack: [] });
      return;
    }
    set((s) => ({ stack: [...s.stack, entry] }));
  },

  goBack: () => {
    if (get().dismissSheet()) return true;
    if (get().pop()) return true;
    if (get().root !== 'home') {
      set({ root: 'home' });
      return true;
    }
    return false;
  },

  currentRoute: () => {
    const s = get();
    const top = s.stack[s.stack.length - 1];
    if (top) return top;
    return { key: `root:${s.root}`, name: s.root };
  },
}));
