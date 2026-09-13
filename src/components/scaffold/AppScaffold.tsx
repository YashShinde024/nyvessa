import React from 'react';

/**
 * NYVESSA 0.6 AppScaffold — native shell.
 * Adaptive: phone single-column; tablet+ two-column where children opt in.
 * No max-w-md website centering. Safe-area + keyboard insets via CSS vars.
 */
export function AppScaffold({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="nyvessa-app min-h-screen relative text-[var(--text-primary)] font-sans antialiased overflow-x-hidden"
      style={{
        background: 'var(--bg-canvas)',
        paddingTop: 'var(--safe-top, 0px)',
        paddingBottom: 'var(--safe-bottom, 0px)',
      }}
    >
      {children}
    </div>
  );
}

export function PageScaffold({
  header,
  children,
  bottomNav,
}: {
  header?: React.ReactNode;
  children: React.ReactNode;
  bottomNav?: React.ReactNode;
}) {
  return (
    <div className="nyvessa-page">
      {header}
      <main className="nyvessa-page-body">{children}</main>
      {bottomNav}
    </div>
  );
}

export function ScrollablePage({
  children,
  onNearEnd,
  label,
}: {
  children: React.ReactNode;
  onNearEnd?: () => void;
  label?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const handleScroll = React.useCallback(() => {
    const el = ref.current;
    if (!el || !onNearEnd) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 600) onNearEnd();
  }, [onNearEnd]);
  return (
    <div
      ref={ref}
      role="feed"
      aria-label={label ?? 'Content'}
      aria-busy={false}
      onScroll={handleScroll}
      className="nyvessa-scroll"
      style={{ overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}
    >
      {children}
    </div>
  );
}

export function SliverHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="nyvessa-sliver" aria-label={title}>
      <h1 className="nyvessa-sliver-title">{title}</h1>
      {subtitle ? <p className="nyvessa-sliver-sub">{subtitle}</p> : null}
    </header>
  );
}

export function PinnedSectionHeader({ children }: { children: React.ReactNode }) {
  return (
    <div className="nyvessa-pinned" role="heading" aria-level={2}>
      {children}
    </div>
  );
}
