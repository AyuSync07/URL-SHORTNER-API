import { useRef, useLayoutEffect, useEffect, useState, useId } from 'react';

export default function Header({
  activeView,
  onSwitchView,
  vaultCount,
  theme,
  onToggleTheme,
  isCutting = false,
  isCutSuccess = false,
}) {
  const safeId = useId().replace(/[:]/g, '');
  const clipUpperId = `nav-u-${safeId}`;
  const clipLowerId = `nav-l-${safeId}`;

  const tabShortenRef = useRef(null);
  const tabVaultRef = useRef(null);
  const [pillStyle, setPillStyle] = useState({ width: 0, left: 0, ready: false });

  useLayoutEffect(() => {
    const updatePill = () => {
      const target = activeView === 'shorten' ? tabShortenRef.current : tabVaultRef.current;
      if (!target) return;
      setPillStyle({
        width: target.offsetWidth,
        left: target.offsetLeft - 4,
        ready: true,
      });
    };

    updatePill();
    window.addEventListener('resize', updatePill);
    return () => window.removeEventListener('resize', updatePill);
  }, [activeView, vaultCount]);

  useEffect(() => {
    const target = activeView === 'shorten' ? tabShortenRef.current : tabVaultRef.current;
    if (!target || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      setPillStyle({
        width: target.offsetWidth,
        left: target.offsetLeft - 4,
        ready: true,
      });
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeView]);

  const isDark = theme === 'dark';

  return (
    <header
      className="sticky top-0 z-30 h-16 border-b border-h"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-page) 92%, transparent)',
        backdropFilter: 'blur(10px)',
      }}
    >
      <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-3">
        {/* Left: Animated SNIP Sheared-Link Logo */}
        <button
          id="brand-logo-btn"
          type="button"
          onClick={() => onSwitchView('shorten')}
          className={`brand-btn flex items-center gap-2.5 focus:outline-none cursor-pointer ${
            isCutting ? 'is-cutting' : ''
          } ${isCutSuccess ? 'is-success' : ''}`}
        >
          <span className="w-8 h-8 rounded-md bg-surface border border-hs flex items-center justify-center">
            <svg width="20" height="20" viewBox="0 0 64 64" fill="none" className="overflow-visible" aria-hidden="true">
              <defs>
                <clipPath id={clipUpperId}>
                  <polygon points="-14,-14 78,-14 -14,78" />
                </clipPath>
                <clipPath id={clipLowerId}>
                  <polygon points="78,-14 78,78 -14,78" />
                </clipPath>
              </defs>
              <g className="logo-upper">
                <g clipPath={`url(#${clipUpperId})`}>
                  <rect x="10" y="18" width="44" height="28" rx="14" stroke="var(--ink)" strokeWidth="6.5" />
                  <line x1="22" y1="32" x2="42" y2="32" stroke="var(--ink)" strokeWidth="4.5" strokeLinecap="round" />
                </g>
              </g>
              <g className="logo-lower">
                <g clipPath={`url(#${clipLowerId})`}>
                  <rect x="10" y="18" width="44" height="28" rx="14" stroke="var(--ink)" strokeWidth="6.5" />
                  <line x1="22" y1="32" x2="42" y2="32" stroke="var(--ink)" strokeWidth="4.5" strokeLinecap="round" />
                </g>
              </g>
              <line
                className="logo-blade"
                x1="53"
                y1="11"
                x2="11"
                y2="53"
                stroke="var(--accent)"
                strokeWidth="4.5"
                strokeLinecap="square"
              />
            </svg>
          </span>
          <span className="font-display font-bold text-lg tracking-[-0.04em] text-ink">
            SNIP<span className="text-accent">.</span>
          </span>
        </button>

        {/* Center: Shorten / Vault Switcher */}
        <nav
          aria-label="Primary Views"
          className="relative inline-flex items-center p-1 rounded-lg bg-surface border border-h"
        >
          <div
            aria-hidden="true"
            className="sliding-pill absolute top-1 bottom-1 left-1 rounded-md pointer-events-none"
            style={{
              backgroundColor: 'var(--ink)',
              width: `${pillStyle.width}px`,
              transform: `translateX(${pillStyle.left}px)`,
              opacity: pillStyle.ready ? 1 : 0,
            }}
          />
          <button
            ref={tabShortenRef}
            type="button"
            role="tab"
            aria-selected={activeView === 'shorten'}
            onClick={() => onSwitchView('shorten')}
            className="relative z-10 px-3 sm:px-4 py-1.5 rounded-md font-mono text-[11px] sm:text-xs font-medium transition-colors cursor-pointer"
            style={{
              color: activeView === 'shorten' ? 'var(--bg-surface)' : 'var(--muted)',
            }}
          >
            Shorten
          </button>
          <button
            ref={tabVaultRef}
            type="button"
            role="tab"
            aria-selected={activeView === 'vault'}
            onClick={() => onSwitchView('vault')}
            className="relative z-10 px-3 sm:px-4 py-1.5 rounded-md font-mono text-[11px] sm:text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer"
            style={{
              color: activeView === 'vault' ? 'var(--bg-surface)' : 'var(--muted)',
            }}
          >
            <span>Vault</span>
            <span className="tabular-nums px-1.5 py-0.5 rounded text-[10px] leading-none bg-tray text-ink border border-h">
              {vaultCount}
            </span>
          </button>
        </nav>

        {/* Right: Minimal Sun / Moon Theme Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          className="h-8 w-8 rounded-md bg-surface border border-hs hover:border-[var(--ink)] text-ink flex items-center justify-center transition-colors cursor-pointer"
        >
          {isDark ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2" />
              <path d="M12 20v2" />
              <path d="m4.93 4.93 1.41 1.41" />
              <path d="m17.66 17.66 1.41 1.41" />
              <path d="M2 12h2" />
              <path d="M20 12h2" />
              <path d="m6.34 17.66-1.41 1.41" />
              <path d="m19.07 4.93-1.41 1.41" />
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            </svg>
          )}
        </button>
      </div>
    </header>
  );
}
