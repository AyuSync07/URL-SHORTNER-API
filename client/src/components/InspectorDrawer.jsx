import { useState, useEffect } from 'react';
import {
  formatDisplayUrl,
  getLinkStatus,
  toDatetimeLocal,
  isValidHttpUrl,
} from '../utils/formatters.js';
import { snipApi } from '../services/snipApi.js';

const RANGES = ['24H', '7D', '30D'];

export default function InspectorDrawer({
  link,
  isOpen,
  onClose,
  onUpdate,
  onDelete,
  onNotify,
  onRedirectLaunched,
}) {
  const [range, setRange] = useState('7D');
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [editUrl, setEditUrl] = useState('');
  const [editExp, setEditExp] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteArmed, setDeleteArmed] = useState(false);

  useEffect(() => {
    if (!link) return;
    setEditUrl(link.originalUrl || '');
    setEditExp(toDatetimeLocal(link.expiresAt));
    setDeleteArmed(false);
    setHoveredIdx(null);
  }, [link?.id, link?.originalUrl, link?.expiresAt]);

  useEffect(() => {
    if (!deleteArmed) return;
    const timer = setTimeout(() => setDeleteArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [deleteArmed]);

  const st = link ? getLinkStatus(link) : 'active';
  const stColor =
    st === 'active' ? 'var(--emerald)' : st === 'expiring' ? 'var(--amber)' : 'var(--crimson)';

  const buckets =
    (link && link.analytics && Array.isArray(link.analytics[range])
      ? link.analytics[range]
      : null) || [];
  const maxVal = Math.max(1, ...buckets.map((b) => b.count));
  const slot = buckets.length ? 360 / buckets.length : 360;
  const bw = Math.min(26, slot * 0.55);

  const history = link && Array.isArray(link.clickHistory) ? link.clickHistory : [];

  const handleSave = async (e) => {
    e.preventDefault();
    if (!link || saving) return;

    const trimmed = editUrl.trim();
    if (!isValidHttpUrl(trimmed)) {
      onNotify?.('Invalid URL', 'crimson');
      return;
    }

    let expiresAt = null;
    if (editExp) {
      const d = new Date(editExp);
      if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
        onNotify?.('Expiration date must be in the future', 'crimson');
        return;
      }
      expiresAt = d.toISOString();
    }

    setSaving(true);
    try {
      await onUpdate(link.id, { originalUrl: trimmed, expiresAt });
      onNotify?.('Link updated', 'emerald');
    } catch (err) {
      onNotify?.(err.message || 'Failed to update link', 'crimson');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!link) return;
    if (!deleteArmed) {
      setDeleteArmed(true);
      return;
    }
    try {
      await onDelete(link.id);
      setDeleteArmed(false);
      onNotify?.('Link deleted', 'crimson');
    } catch (err) {
      onNotify?.(err.message || 'Failed to delete link', 'crimson');
    }
  };

  const handleClose = () => {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    onClose();
  };

  return (
    <div
      className={`drawer-backdrop fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex justify-end ${
        isOpen && link ? 'is-open' : ''
      }`}
      aria-hidden={!isOpen || !link}
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        className="drawer-panel w-full max-w-lg h-full flex flex-col overflow-y-auto"
      >
        {link && (
          <>
            <div
              className="sticky top-0 z-10 px-6 py-4 border-b border-h flex items-center justify-between gap-3"
              style={{ background: 'var(--bg-page)' }}
            >
              <div className="min-w-0">
                <span
                  className="inline-block px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase mb-1"
                  style={{
                    color: stColor,
                    background: `color-mix(in srgb, ${stColor} 14%, transparent)`,
                  }}
                >
                  {st.toUpperCase()}
                </span>
                <h2 className="font-mono font-bold text-lg text-ink truncate">
                  <a
                    href={link.shortUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onRedirectLaunched?.(link.id)}
                    className="hover:text-accent transition-colors"
                  >
                    {formatDisplayUrl(link)}
                  </a>
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close Inspector"
                onClick={handleClose}
                className="w-8 h-8 rounded-md bg-surface border border-hs flex items-center justify-center text-ink cursor-pointer"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="p-6 flex flex-col gap-5">
              {/* 24H / 7D / 30D Analytics Bar Chart */}
              <div className="bg-surface border border-h rounded-xl p-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted block">
                      Click Analytics
                    </span>
                    <span className="font-display font-bold text-2xl tabular-nums text-ink">
                      {(link.clicks || 0).toLocaleString()} clicks
                    </span>
                  </div>
                  <div className="inline-flex p-0.5 rounded-md bg-tray border border-h font-mono text-[11px]">
                    {RANGES.map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setRange(r);
                          setHoveredIdx(null);
                        }}
                        className="px-2 py-0.5 rounded cursor-pointer transition-colors"
                        style={
                          range === r
                            ? {
                                background: 'var(--ink)',
                                color: 'var(--bg-surface)',
                                fontWeight: 600,
                              }
                            : { color: 'var(--muted)' }
                        }
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative">
                  {hoveredIdx !== null && buckets[hoveredIdx] && (
                    <div
                      className="absolute top-0 right-0 px-2 py-0.5 rounded font-mono text-[10px] tabular-nums pointer-events-none z-10"
                      style={{ background: 'var(--ink)', color: 'var(--bg-surface)' }}
                    >
                      {buckets[hoveredIdx].label} · {buckets[hoveredIdx].count}{' '}
                      {buckets[hoveredIdx].count === 1 ? 'click' : 'clicks'}
                    </div>
                  )}

                  <svg viewBox="0 0 360 124" className="w-full h-32 overflow-visible">
                    <line x1="0" y1="20" x2="360" y2="20" stroke="var(--hairline)" strokeDasharray="3 3" />
                    <line x1="0" y1="60" x2="360" y2="60" stroke="var(--hairline)" strokeDasharray="3 3" />
                    <line x1="0" y1="100" x2="360" y2="100" stroke="var(--hairline-strong)" />
                    {buckets.map((bucket, i) => {
                      const h = Math.max(4, Math.round((bucket.count / maxVal) * 78));
                      const x = Math.round(i * slot + (slot - bw) / 2);
                      const isLatest = i === buckets.length - 1;
                      return (
                        <g key={`${range}-${bucket.label}`}>
                          <rect
                            x={x}
                            y={100 - h}
                            width={bw}
                            height={h}
                            rx="3"
                            fill={hoveredIdx === i || isLatest ? 'var(--accent)' : 'var(--ink)'}
                            className="chart-bar cursor-pointer"
                            style={{ animationDelay: `${i * 35}ms` }}
                            onMouseEnter={() => setHoveredIdx(i)}
                            onMouseLeave={() => setHoveredIdx(null)}
                          />
                          <text
                            x={Math.round(i * slot + slot / 2)}
                            y="118"
                            textAnchor="middle"
                            fill="var(--muted)"
                            fontFamily="JetBrains Mono, monospace"
                            fontSize="10"
                          >
                            {bucket.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              </div>

              {/* Recent Click Timestamps */}
              <div className="bg-surface border border-h rounded-xl p-4">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted block mb-2">
                  Recent Click Timestamps
                </span>
                <ul className="divide-y font-mono text-xs max-h-36 overflow-y-auto" style={{ borderColor: 'var(--hairline)' }}>
                  {history.length > 0 ? (
                    history.slice(0, 12).map((ev, i) => (
                      <li
                        key={`${ev.timestamp}-${i}`}
                        className="py-1.5 flex justify-between gap-2"
                        style={{ borderColor: 'var(--hairline)' }}
                      >
                        <span className="text-ink tabular-nums">
                          {new Date(ev.timestamp).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}{' '}
                          · {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                        <span style={{ color: 'var(--emerald)' }}>302</span>
                      </li>
                    ))
                  ) : (
                    <li className="py-2 text-muted">No clicks recorded yet.</li>
                  )}
                </ul>
              </div>

              {/* QR Studio (Always High-Contrast White Quiet-Zone Frame) */}
              <div className="bg-surface border border-h rounded-xl p-4 flex items-center gap-4">
                <div className="p-2 rounded-lg bg-white border border-hs shrink-0">
                  <img
                    src={snipApi.getQrUrl(link.id, { format: 'svg' })}
                    alt={`QR code for ${formatDisplayUrl(link)}`}
                    width={84}
                    height={84}
                    className="block w-[84px] h-[84px]"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    QR Studio
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href={snipApi.getQrUrl(link.id, { format: 'png', download: true })}
                      download={`snip-${link.shortCode}.png`}
                      onClick={() => onNotify?.('QR PNG downloading', 'emerald')}
                      className="px-2.5 py-1 rounded bg-tray border border-hs hover:border-[var(--ink)] font-mono text-[11px] text-ink transition-colors"
                    >
                      Download PNG
                    </a>
                    <a
                      href={snipApi.getQrUrl(link.id, { format: 'svg', download: true })}
                      download={`snip-${link.shortCode}.svg`}
                      onClick={() => onNotify?.('QR SVG downloading', 'emerald')}
                      className="px-2.5 py-1 rounded bg-tray border border-hs hover:border-[var(--ink)] font-mono text-[11px] text-ink transition-colors"
                    >
                      Download SVG
                    </a>
                  </div>
                </div>
              </div>

              {/* Quick Edit + Two-Step Delete */}
              <form onSubmit={handleSave} className="bg-surface border border-h rounded-xl p-4 flex flex-col gap-3">
                <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  Quick Edit
                </span>
                <input
                  id="insp-edit-url"
                  name="originalUrl"
                  type="url"
                  required
                  value={editUrl}
                  onChange={(e) => setEditUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-tray border border-hs font-mono text-xs text-ink focus:outline-none focus:border-[var(--ink)]"
                />
                <input
                  id="insp-edit-exp"
                  name="expiresAt"
                  type="datetime-local"
                  value={editExp}
                  onChange={(e) => setEditExp(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-tray border border-hs font-mono text-xs text-ink focus:outline-none focus:border-[var(--ink)]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="flex-1 h-9 rounded-lg font-mono text-xs font-medium cursor-pointer disabled:opacity-60"
                    style={{ background: 'var(--ink)', color: 'var(--bg-surface)' }}
                  >
                    {saving ? 'Saving...' : 'Save Changes'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="h-9 px-3 rounded-lg border font-mono text-xs font-medium cursor-pointer transition-colors"
                    style={
                      deleteArmed
                        ? {
                            background: 'var(--crimson)',
                            color: '#FFFFFF',
                            borderColor: 'var(--crimson)',
                          }
                        : {
                            color: 'var(--crimson)',
                            borderColor: 'color-mix(in srgb, var(--crimson) 40%, transparent)',
                          }
                    }
                  >
                    {deleteArmed ? 'Confirm Delete' : 'Delete'}
                  </button>
                </div>
              </form>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
