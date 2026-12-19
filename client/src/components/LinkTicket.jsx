import { useState, useEffect } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  formatDisplayUrl,
  formatExpiryCountdown,
  copyToClipboard,
} from '../utils/formatters.js';
import { snipApi } from '../services/snipApi.js';
import { useSmoothNumber } from '../hooks/useSmoothNumber.js';
import { SNIP_SPRING, SPRING_TICKET, EASE_OUT_EXPO } from '../utils/motionConfig.js';

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export default function LinkTicket({
  ticket,
  ticketKey,
  onInspect,
  onNotify,
  onRedirectLaunched,
}) {
  const reduced = useReducedMotion();
  const [scrambledText, setScrambledText] = useState('');
  const [copied, setCopied] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [plusOneKey, setPlusOneKey] = useState(0);

  const displayUrl = formatDisplayUrl(ticket);
  const smoothClicks = Math.round(useSmoothNumber(ticket ? ticket.clicks || 0 : 0, 320));
  const savedPct = ticket
    ? Math.max(
        0,
        Math.round(((ticket.originalUrl.length - displayUrl.length) / ticket.originalUrl.length) * 100)
      )
    : 0;

  // 360ms Cipher Scramble reveal on new ticket
  useEffect(() => {
    if (!ticket) return;
    setCopied(false);
    setQrOpen(false);

    if (reduced) {
      setScrambledText(displayUrl);
      return;
    }

    const slug = ticket.shortCode;
    const prefix = displayUrl.endsWith(`/${slug}`)
      ? displayUrl.slice(0, displayUrl.length - slug.length)
      : '';

    const duration = 360;
    const start = performance.now();
    let rafId;

    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      const locked = Math.floor(p * slug.length);
      let out = prefix;
      for (let i = 0; i < slug.length; i++) {
        out += i < locked ? slug[i] : GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
      }
      setScrambledText(out);
      if (p < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setScrambledText(displayUrl);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [ticketKey, ticket?.shortCode, displayUrl, reduced]);

  if (!ticket) return null;

  const handleCopy = async () => {
    const ok = await copyToClipboard(ticket.shortUrl);
    if (!ok) {
      onNotify?.('Failed to copy link', 'crimson');
      return;
    }
    setCopied(true);
    onNotify?.(`Copied ${displayUrl}`, 'emerald');
    setTimeout(() => setCopied(false), 1800);
  };

  const handleLaunchRedirect = () => {
    setPlusOneKey((k) => k + 1);
    onRedirectLaunched?.(ticket.id);
  };

  const qrPreviewUrl = snipApi.getQrUrl(ticket.id, { format: 'svg' });
  const qrDownloadPng = snipApi.getQrUrl(ticket.id, { format: 'png', download: true });
  const qrDownloadSvg = snipApi.getQrUrl(ticket.id, { format: 'svg', download: true });

  return (
    <div className="mt-8" aria-live="polite">
      <AnimatePresence mode="wait">
        <motion.div
          key={ticketKey}
          initial={
            reduced
              ? { opacity: 0 }
              : { opacity: 0, y: -22, clipPath: 'inset(0% 0% 100% 0% round 12px)' }
          }
          animate={
            reduced
              ? { opacity: 1 }
              : { opacity: 1, y: 0, clipPath: 'inset(0% 0% 0% 0% round 12px)' }
          }
          exit={
            reduced
              ? { opacity: 0 }
              : { opacity: 0, y: -12, clipPath: 'inset(0% 0% 100% 0% round 12px)' }
          }
          transition={SPRING_TICKET}
          className="relative bg-surface border border-hairline-strong rounded-xl overflow-visible transition-colors duration-200"
        >
          {/* Side Perforation Notches */}
          <span className="ticket-notch -left-[10px] top-[58%]" aria-hidden="true" />
          <span className="ticket-notch -right-[10px] top-[58%]" aria-hidden="true" />

          {/* Upper Ticket Body */}
          <div className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald" />
                <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-graphite">
                  Printed Link Ticket
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-emerald bg-emerald/12 px-2 py-0.5 rounded tabular-nums">
                  {savedPct}% SHORTER
                </span>
                <span className="font-mono text-[11px] text-graphite bg-elevated border border-hairline px-2 py-0.5 rounded tabular-nums uppercase">
                  {ticket.expiresAt ? formatExpiryCountdown(ticket) : 'NO EXPIRY'}
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <a
                href={ticket.shortUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleLaunchRedirect}
                className="font-mono font-bold text-xl sm:text-2xl tracking-tight text-ink hover:text-vermilion transition-colors break-all w-fit"
              >
                {scrambledText || displayUrl}
              </a>
              <p className="font-mono text-xs text-graphite truncate" title={ticket.originalUrl}>
                {ticket.originalUrl}
              </p>
            </div>
          </div>

          {/* Dashed Perforated Tear Line */}
          <div className="border-t border-dashed border-hairline-strong mx-4" />

          {/* Lower Ticket Actions Bar */}
          <div className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {/* Morphing Copy Link Button with Animated Checkmark Draw-In */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={handleCopy}
                className={`h-9 px-3.5 rounded-lg font-mono text-xs font-medium transition-colors duration-200 flex items-center gap-2 cursor-pointer ${
                  copied
                    ? 'bg-emerald text-white'
                    : 'bg-ink hover:opacity-90 text-ink-contrast'
                }`}
              >
                <AnimatePresence mode="wait" initial={false}>
                  {copied ? (
                    <motion.svg
                      key="check"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth="3"
                      initial={{ scale: 0.7, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.7, opacity: 0 }}
                      transition={{ duration: 0.16 }}
                    >
                      <motion.path
                        d="M5 13l4 4L19 7"
                        initial={{ pathLength: 0 }}
                        animate={{ pathLength: 1 }}
                        transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                      />
                    </motion.svg>
                  ) : (
                    <motion.svg
                      key="copy"
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      initial={{ scale: 0.85, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.85, opacity: 0 }}
                      transition={{ duration: 0.14 }}
                    >
                      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                    </motion.svg>
                  )}
                </AnimatePresence>
                <span>{copied ? 'Copied' : 'Copy Link'}</span>
              </motion.button>

              {/* Real Redirect Launch Button */}
              <motion.a
                href={ticket.shortUrl}
                target="_blank"
                rel="noopener noreferrer"
                whileTap={{ scale: 0.96 }}
                onClick={handleLaunchRedirect}
                className="relative h-9 px-3.5 rounded-lg bg-elevated border border-hairline-strong hover:border-ink text-ink font-mono text-xs font-medium transition-colors duration-200 flex items-center gap-1.5"
              >
                <AnimatePresence>
                  {plusOneKey > 0 && (
                    <motion.span
                      key={plusOneKey}
                      initial={{ opacity: 1, y: 0, scale: 0.85 }}
                      animate={{ opacity: 0, y: -28, scale: 1.05 }}
                      transition={{ duration: 0.65, ease: EASE_OUT_EXPO }}
                      className="pointer-events-none absolute right-2 -top-2 font-mono font-bold text-xs text-vermilion z-30"
                    >
                      +1
                    </motion.span>
                  )}
                </AnimatePresence>
                <span>Open Redirect</span>
                <span className="text-vermilion font-semibold">↗</span>
                <span className="tabular-nums ml-1 px-1.5 py-0.5 rounded bg-surface border border-hairline text-[10px]">
                  {smoothClicks}
                </span>
              </motion.a>

              {/* QR Code Toggle */}
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                aria-expanded={qrOpen}
                aria-controls="ticket-qr-accordion"
                onClick={() => setQrOpen((v) => !v)}
                className="h-9 px-3 rounded-lg bg-surface border border-hairline-strong hover:border-ink text-ink font-mono text-xs font-medium transition-colors duration-200 flex items-center gap-1.5 cursor-pointer"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                  <rect x="14" y="14" width="3" height="3" />
                  <rect x="19" y="19" width="2" height="2" />
                </svg>
                <span>QR Code</span>
              </motion.button>
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => onInspect(ticket.id)}
              className="font-mono text-xs text-graphite hover:text-ink underline decoration-hairline-strong underline-offset-4 transition-colors cursor-pointer"
            >
              Inspect in Vault →
            </motion.button>
          </div>

          {/* Smooth QR Code Reveal Drawer inside Ticket — Always-Light Quiet Zone for Dark Mode Scannability */}
          <AnimatePresence initial={false}>
            {qrOpen && (
              <motion.div
                id="ticket-qr-accordion"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                className="border-t border-hairline bg-elevated/55 rounded-b-xl overflow-hidden"
              >
                <div className="p-5 flex flex-wrap items-center gap-5">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={SNIP_SPRING}
                    className="p-2.5 bg-white border border-hairline-strong rounded-lg shrink-0"
                  >
                    <img
                      src={qrPreviewUrl}
                      alt={`QR code for ${displayUrl}`}
                      width={112}
                      height={112}
                      className="block w-28 h-28"
                    />
                  </motion.div>
                  <div className="flex flex-col gap-2">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-graphite">
                      Scannable QR Asset
                    </span>
                    <p className="text-xs text-graphite max-w-xs">
                      Generated by the Express backend using{' '}
                      <code className="font-mono text-ink">qrcode</code>. Framed in a high-contrast light quiet zone for reliable scanning in any theme.
                    </p>
                    <div className="flex items-center gap-2 pt-1">
                      <motion.a
                        whileTap={{ scale: 0.96 }}
                        href={qrDownloadPng}
                        download={`snip-${ticket.shortCode}.png`}
                        onClick={() => onNotify?.('QR PNG downloading', 'ink')}
                        className="px-3 py-1.5 rounded-md bg-surface border border-hairline-strong hover:border-ink font-mono text-xs font-medium text-ink transition-colors"
                      >
                        Download PNG
                      </motion.a>
                      <motion.a
                        whileTap={{ scale: 0.96 }}
                        href={qrDownloadSvg}
                        download={`snip-${ticket.shortCode}.svg`}
                        onClick={() => onNotify?.('QR SVG downloading', 'ink')}
                        className="px-3 py-1.5 rounded-md bg-surface border border-hairline-strong hover:border-ink font-mono text-xs font-medium text-ink transition-colors"
                      >
                        Download SVG
                      </motion.a>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
