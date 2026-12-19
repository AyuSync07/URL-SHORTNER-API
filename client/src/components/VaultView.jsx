import { useRef, useState, useEffect, useLayoutEffect } from 'react';
import {
  formatDisplayUrl,
  getLinkStatus,
  buildSparklinePoints,
  copyToClipboard,
} from '../utils/formatters.js';
import { playScissorSnick } from '../utils/soundEngine.js';
import { runRollCounter } from '../utils/animationHelpers.js';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'expiring', label: 'Expiring' },
  { id: 'expired', label: 'Expired' },
];

function VaultRowContent({ item, isArmed, onCopy, onInspect, onDeleteClick, onRedirectLaunched }) {
  const st = getLinkStatus(item);
  const dotColor =
    st === 'active' ? 'var(--emerald)' : st === 'expiring' ? 'var(--amber)' : 'var(--crimson)';
  const displayUrl = formatDisplayUrl(item);

  return (
    <div className="grid grid-cols-1 md:grid-cols-[1.3fr_1.6fr_0.9fr_0.8fr_196px] items-center gap-3 md:gap-4 px-5 py-4 hover:bg-[color-mix(in_srgb,var(--bg-tray)_50%,transparent)] cursor-pointer transition-colors">
      <a
        href={item.shortUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.stopPropagation();
          onRedirectLaunched?.(item.id);
        }}
        className="font-mono font-semibold text-sm text-ink hover:text-accent transition-colors truncate w-fit max-w-full"
      >
        {displayUrl}
      </a>

      <span className="font-mono text-xs text-muted truncate" title={item.originalUrl}>
        {item.originalUrl}
      </span>

      <div className="flex items-center md:justify-end gap-2">
        <svg width="44" height="14" viewBox="0 0 44 14" fill="none" className="text-muted shrink-0" aria-hidden="true">
          <polyline
            points={buildSparklinePoints(item.sparkline)}
            stroke="currentColor"
            strokeWidth="1.4"
            fill="none"
          />
        </svg>
        <span className="font-mono font-semibold text-sm tabular-nums text-ink">
          {(item.clicks || 0).toLocaleString()}
        </span>
      </div>

      <div className="flex items-center gap-2 font-mono text-xs text-muted">
        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: dotColor }} />
        <span className="capitalize">{st}</span>
      </div>

      <div className="flex items-center md:justify-end gap-1.5">
        <button
          type="button"
          onClick={(e) => onCopy?.(e, item)}
          className="px-2 py-1 rounded bg-tray border border-h hover:border-[var(--ink)] font-mono text-[11px] text-ink transition-colors cursor-pointer"
        >
          Copy
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onInspect?.(item.id);
          }}
          className="px-2 py-1 rounded bg-tray border border-h hover:border-[var(--ink)] font-mono text-[11px] text-ink transition-colors cursor-pointer"
        >
          Inspect
        </button>
        <button
          type="button"
          onClick={(e) => onDeleteClick?.(e, item)}
          className="px-2 py-1 rounded border font-mono text-[11px] transition-colors cursor-pointer"
          style={
            isArmed
              ? {
                  background: 'var(--crimson)',
                  color: '#FFFFFF',
                  borderColor: 'var(--crimson)',
                }
              : {
                  color: 'var(--crimson)',
                  borderColor: 'color-mix(in srgb, var(--crimson) 35%, transparent)',
                }
          }
        >
          {isArmed ? 'Confirm Cut' : 'Delete'}
        </button>
      </div>
    </div>
  );
}

export default function VaultView({
  links,
  stats,
  query,
  onQueryChange,
  loading,
  error,
  onInspect,
  onDelete,
  onNotify,
  onRedirectLaunched,
  soundEnabled,
}) {
  const filterBtnRefs = useRef({});
  const [filterPill, setFilterPill] = useState({ width: 0, left: 0, ready: false });
  const [armedDeleteId, setArmedDeleteId] = useState(null);
  const [shearingMap, setShearingMap] = useState({}); // id -> 'slashing' | 'sheared' | 'collapsed'

  const activeRate = stats.totalLinks
    ? Math.round((stats.activeLinks / stats.totalLinks) * 100)
    : 0;

  const [displayLinks, setDisplayLinks] = useState(stats.totalLinks || 0);
  const [displayClicks, setDisplayClicks] = useState(stats.totalClicks || 0);
  const [displayActive, setDisplayActive] = useState(activeRate);

  useEffect(() => {
    const cancel1 = runRollCounter(stats.totalLinks || 0, setDisplayLinks);
    const cancel2 = runRollCounter(stats.totalClicks || 0, setDisplayClicks);
    const cancel3 = runRollCounter(activeRate, setDisplayActive);
    return () => {
      cancel1();
      cancel2();
      cancel3();
    };
  }, [stats.totalLinks, stats.totalClicks, activeRate]);

  useEffect(() => {
    if (!armedDeleteId) return;
    const timer = setTimeout(() => setArmedDeleteId(null), 4000);
    return () => clearTimeout(timer);
  }, [armedDeleteId]);

  useLayoutEffect(() => {
    const updateFilterPill = () => {
      const target = filterBtnRefs.current[query.status];
      if (!target) return;
      setFilterPill({
        width: target.offsetWidth,
        left: target.offsetLeft - 4,
        ready: true,
      });
    };
    updateFilterPill();
    window.addEventListener('resize', updateFilterPill);
    return () => window.removeEventListener('resize', updateFilterPill);
  }, [query.status]);

  const handleCopy = async (e, item) => {
    e.stopPropagation();
    const ok = await copyToClipboard(item.shortUrl);
    if (ok) {
      onNotify?.(`Copied ${formatDisplayUrl(item)}`, 'emerald');
    } else {
      onNotify?.('Failed to copy link', 'crimson');
    }
  };

  // Exact Shear-to-Delete choreography (razor slash -> split upper/lower halves -> collapse -> DELETE /api/urls/:id)
  const handleDeleteClick = (e, item) => {
    e.stopPropagation();
    if (shearingMap[item.id]) return;

    if (armedDeleteId !== item.id) {
      setArmedDeleteId(item.id);
      return;
    }

    setArmedDeleteId(null);
    playScissorSnick(soundEnabled);

    // Stage 1: Horizontal vermilion razor slash across row + split halves visible
    setShearingMap((prev) => ({ ...prev, [item.id]: 'slashing' }));

    // Stage 2: Physically split upper & lower halves apart with tilt
    setTimeout(() => {
      setShearingMap((prev) => ({ ...prev, [item.id]: 'sheared' }));
    }, 120);

    // Stage 3: Collapse row height to 0
    setTimeout(() => {
      setShearingMap((prev) => ({ ...prev, [item.id]: 'collapsed' }));
    }, 360);

    // Stage 4: Execute real MongoDB DELETE
    setTimeout(async () => {
      try {
        await onDelete(item.id);
        onNotify?.(`Sheared /${item.shortCode}`, 'emerald');
      } catch (err) {
        onNotify?.(err.message || 'Failed to delete link', 'crimson');
      } finally {
        setShearingMap((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }
    }, 660);
  };

  return (
    <section className="flex-1 px-4 sm:px-6 py-8 sm:py-10">
      <div className="max-w-6xl mx-auto flex flex-col gap-6">
        {/* Private Vault Scope Indicator */}
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-surface border border-h font-mono text-[10px] tracking-[0.14em] uppercase text-muted">
            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--emerald)' }} />
            <span>Private Vault · This Browser Only</span>
          </span>
        </div>

        {/* Typographic Telemetry Strip */}
        <div
          className="bg-surface border border-h rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x"
          style={{ borderColor: 'var(--hairline)' }}
        >
          <div className="p-5 flex flex-col gap-1" style={{ borderColor: 'var(--hairline)' }}>
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Total Links
            </span>
            <span className="font-display font-bold text-3xl tabular-nums text-ink">
              {displayLinks.toLocaleString()}
            </span>
          </div>
          <div className="p-5 flex flex-col gap-1" style={{ borderColor: 'var(--hairline)' }}>
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Total Clicks
            </span>
            <span className="font-display font-bold text-3xl tabular-nums text-ink">
              {displayClicks.toLocaleString()}
            </span>
          </div>
          <div className="p-5 flex flex-col gap-1" style={{ borderColor: 'var(--hairline)' }}>
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Active %
            </span>
            <span
              className="font-display font-bold text-3xl tabular-nums"
              style={{ color: 'var(--emerald)' }}
            >
              {displayActive}%
            </span>
          </div>
          <div className="p-5 flex flex-col gap-1 min-w-0" style={{ borderColor: 'var(--hairline)' }}>
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted">
              Top Link
            </span>
            <span className="font-mono font-bold text-lg sm:text-xl text-accent truncate mt-1">
              {stats.topLink ? `/${stats.topLink.shortCode}` : '—'}
            </span>
          </div>
        </div>

        {/* Search, Filter Pills & Sort */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={query.search}
              onChange={(e) => onQueryChange((q) => ({ ...q, search: e.target.value }))}
              placeholder="Search code, alias, or destination URL..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-surface border border-hs focus:border-[var(--ink)] font-mono text-xs text-ink placeholder:text-muted/60 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div
              className="relative inline-flex items-center p-1 rounded-lg bg-surface border border-h"
              role="group"
              aria-label="Filter links by status"
            >
              <div
                aria-hidden="true"
                className="sliding-pill absolute top-1 bottom-1 left-1 rounded-md pointer-events-none"
                style={{
                  background: 'var(--ink)',
                  width: `${filterPill.width}px`,
                  transform: `translateX(${filterPill.left}px)`,
                  opacity: filterPill.ready ? 1 : 0,
                }}
              />
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  ref={(el) => {
                    filterBtnRefs.current[f.id] = el;
                  }}
                  type="button"
                  onClick={() => onQueryChange((q) => ({ ...q, status: f.id }))}
                  className="relative z-10 px-3 py-1 rounded-md font-mono text-xs cursor-pointer transition-colors"
                  style={{
                    color: query.status === f.id ? 'var(--bg-surface)' : 'var(--muted)',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <select
              aria-label="Sort links"
              value={query.sort}
              onChange={(e) => onQueryChange((q) => ({ ...q, sort: e.target.value }))}
              className="px-3 py-2 rounded-lg bg-surface border border-hs font-mono text-xs text-ink focus:outline-none cursor-pointer"
            >
              <option value="clicks">Most Clicks</option>
              <option value="recent">Newest</option>
              <option value="expiring">Expiring Soon</option>
            </select>
          </div>
        </div>

        {/* Ledger Table */}
        <div className="bg-surface border border-h rounded-xl overflow-hidden">
          <div className="hidden md:grid grid-cols-[1.3fr_1.6fr_0.9fr_0.8fr_196px] gap-4 px-5 py-3 border-b border-h bg-tray font-mono text-[11px] uppercase tracking-wider text-muted">
            <span>Short URL</span>
            <span>Destination</span>
            <span className="text-right">Clicks</span>
            <span>Status</span>
            <span className="text-right">Actions</span>
          </div>

          {error && (
            <div className="p-8 text-center font-mono text-xs" style={{ color: 'var(--crimson)' }}>
              {error}
            </div>
          )}

          {!error && loading && links.length === 0 && (
            <div className="p-10 text-center font-mono text-xs text-muted">
              Loading links...
            </div>
          )}

          {!error && !loading && links.length === 0 && (
            <div className="p-10 text-center font-mono text-xs text-muted">
              No links match your filter.
            </div>
          )}

          {!error && links.length > 0 && (
            <div className="divide-y" style={{ borderColor: 'var(--hairline)' }}>
              {links.map((item) => {
                const shearPhase = shearingMap[item.id]; // undefined | 'slashing' | 'sheared' | 'collapsed'
                const isShearing = Boolean(shearPhase);
                const isSheared = shearPhase === 'sheared' || shearPhase === 'collapsed';
                const isCollapsed = shearPhase === 'collapsed';

                return (
                  <div
                    key={item.id}
                    onClick={() => !isShearing && onInspect(item.id)}
                    style={{ borderColor: 'var(--hairline)' }}
                    className={`vault-row-wrap ${isSheared ? 'is-sheared' : ''} ${
                      isCollapsed ? 'is-collapsed' : ''
                    }`}
                  >
                    {/* Live Row Content (fades as soon as split halves mount) */}
                    <div style={{ opacity: isShearing ? 0 : 1 }}>
                      <VaultRowContent
                        item={item}
                        isArmed={armedDeleteId === item.id}
                        onCopy={handleCopy}
                        onInspect={onInspect}
                        onDeleteClick={handleDeleteClick}
                        onRedirectLaunched={onRedirectLaunched}
                      />
                    </div>

                    {/* Shear-to-Delete Upper/Lower Split Halves + Horizontal Razor Slash */}
                    {isShearing && (
                      <>
                        <div className="shear-half-top">
                          <VaultRowContent item={item} isArmed={false} />
                        </div>
                        <div className="shear-half-bottom">
                          <VaultRowContent item={item} isArmed={false} />
                        </div>
                        <div className="shear-slash-line is-slashing" />
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
