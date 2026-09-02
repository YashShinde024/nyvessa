/**
 * Back-surface registry — LIFO stack of closable surfaces (sheets, modals).
 *
 * Android hardware back must close the topmost open surface, never exit the
 * app from behind a sheet. Surfaces register on open and unregister on
 * close/unmount; App.tsx consults closeTopBackSurface() before its own
 * cascade and includes the registry depth in its history guard.
 */

type CloseFn = () => void;

interface BackSurfaceEntry {
  id: string;
  close: CloseFn;
}

const stack: BackSurfaceEntry[] = [];
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of listeners) l();
}

export function registerBackSurface(id: string, close: CloseFn): void {
  const existing = stack.findIndex((e) => e.id === id);
  if (existing >= 0) stack.splice(existing, 1); // re-register = move to top
  stack.push({ id, close });
  notify();
}

export function unregisterBackSurface(id: string): void {
  const idx = stack.findIndex((e) => e.id === id);
  if (idx >= 0) stack.splice(idx, 1);
  notify();
}

/** Closes the topmost registered surface. True when something closed. */
export function closeTopBackSurface(): boolean {
  const top = stack[stack.length - 1];
  if (!top) return false;
  try {
    top.close();
  } catch {
    // close must never crash the back handler
  }
  unregisterBackSurface(top.id);
  return true;
}

export function hasOpenBackSurfaces(): boolean {
  return stack.length > 0;
}

export function backSurfaceCount(): number {
  return stack.length;
}

export function subscribeBackSurfaces(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * React hook: registers `id` as a closable back surface while `active`.
 * Unregisters on close or unmount. Safe to call with changing close fns.
 */
import { useEffect, useRef } from 'react';

export function useBackSurface(active: boolean, id: string, close: CloseFn): void {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!active) return;
    registerBackSurface(id, () => closeRef.current());
    return () => unregisterBackSurface(id);
  }, [active, id]);
}
