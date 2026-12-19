import { useState, useEffect, useRef } from 'react';
import {
  isValidHttpUrl,
  getDisplayHost,
  formatDisplayUrl,
  formatExpiryCountdown,
  computeExpiresAtFromPreset,
  copyToClipboard,
} from '../utils/formatters.js';
import { snipApi } from '../services/snipApi.js';
import { playScissorSnick } from '../utils/soundEngine.js';
import { burst16Sparks, runCipherScramble, prefersReducedMotion } from '../utils/animationHelpers.js';

const EXPIRY_PRESETS = [
  { id: 'never', label: 'Never' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
];

const SAMPLE_LONG_URL =
  'https://github.com/expressjs/express/pull/5892/files#diff-9f8a7c6b5e4d3c2b1a098765';

function formatReceiptExpiry(doc) {
  if (!doc || !doc.expiresAt) return 'NO EXPIRY';
  const label = formatExpiryCountdown(doc).toUpperCase();
  if (label === 'NEVER') return 'NO EXPIRY';
  if (label.startsWith('EXPIRED')) return 'EXPIRED';
  return `EXPIRES IN ${label.replace(' LEFT', '')}`;
}

export default function CommandDock({
  onCreateLink,
  onCheckAlias,
  onNotify,
  onRedirectLaunched,
  onCuttingStateChange,
  onCutSuccess,
  cutSpeed = 1,
  soundEnabled = true,
  lastTicket,
}) {
  const host = getDisplayHost();

  const [originalUrl, setOriginalUrl] = useState('');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [customAlias, setCustomAlias] = useState('');
  const [aliasStatus, setAliasStatus] = useState({ label: 'OPTIONAL', color: 'var(--muted)' });
  const [selectedExp, setSelectedExp] = useState('never');
  const [customExpiry, setCustomExpiry] = useState('');
  const [errorState, setErrorState] = useState(null); // { title, message }

  // Cut sequence state
  const [isCutting, setIsCutting] = useState(false);
  const [snippedDoc, setSnippedDoc] = useState(null);
  const [displayShortUrl, setDisplayShortUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [plusOneKey, setPlusOneKey] = useState(0);

  // Refs for exact imperative 5-phase DOM choreography (1:1 with snip-scissor-studio.html)
  const dockRef = useRef(null);
  const urlInputRef = useRef(null);
  const dockActionsRef = useRef(null);
  const tapeRef = useRef(null);
  const tapeLeftRef = useRef(null);
  const tapeLeftTextRef = useRef(null);
  const tapeRightRef = useRef(null);
  const tapeRightTextRef = useRef(null);
  const cutGuideRef = useRef(null);
  const cutFlashRef = useRef(null);
  const sparksAnchorRef = useRef(null);
  const scissorRef = useRef(null);
  const upperBladeRef = useRef(null);
  const lowerBladeRef = useRef(null);
  const resultOverlayRef = useRef(null);
  const receiptAccRef = useRef(null);
  const aliasReqIdRef = useRef(0);
  const cancelScrambleRef = useRef(null);
  const timersRef = useRef([]);

  // Sync live click updates when user returns from redirect tab
  useEffect(() => {
    if (snippedDoc && lastTicket && lastTicket.id === snippedDoc.id) {
      if (lastTicket.clicks !== snippedDoc.clicks) {
        setSnippedDoc(lastTicket);
      }
    }
  }, [lastTicket, snippedDoc]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => clearTimeout(id));
      timersRef.current = [];
      if (cancelScrambleRef.current) cancelScrambleRef.current();
    };
  }, []);

  const schedule = (fn, ms) => {
    const id = setTimeout(fn, ms);
    timersRef.current.push(id);
    return id;
  };

  // Debounced live custom alias availability check against GET /api/urls/check/:alias
  useEffect(() => {
    const slug = customAlias.trim();
    if (!slug) {
      setAliasStatus({ label: 'OPTIONAL', color: 'var(--muted)' });
      return;
    }
    if (!/^[a-zA-Z0-9_-]{3,32}$/.test(slug)) {
      setAliasStatus({
        label: slug.length < 3 ? 'MIN 3 CHARS' : 'INVALID',
        color: 'var(--crimson)',
      });
      return;
    }

    const reqId = ++aliasReqIdRef.current;
    setAliasStatus({ label: 'CHECKING...', color: 'var(--muted)' });

    const timer = setTimeout(async () => {
      try {
        const res = await onCheckAlias(slug);
        if (aliasReqIdRef.current !== reqId) return;
        if (res.available) {
          setAliasStatus({ label: '✓ AVAILABLE', color: 'var(--emerald)' });
        } else {
          const isReserved = res.reason && res.reason.toLowerCase().includes('reserved');
          setAliasStatus({
            label: isReserved ? '✕ RESERVED' : '✕ TAKEN',
            color: 'var(--crimson)',
          });
        }
      } catch {
        if (aliasReqIdRef.current !== reqId) return;
        setAliasStatus({ label: 'UNAVAILABLE', color: 'var(--muted)' });
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [customAlias, onCheckAlias]);

  // Live compression ratio computation
  const urlLen = originalUrl.trim().length;
  const shortLen = host.length + 1 + (customAlias.trim().length || 6);
  const compPct = urlLen > 0 ? Math.max(0, Math.round(((urlLen - shortLen) / urlLen) * 100)) : 0;

  const triggerDockShake = (title, message) => {
    setErrorState({ title, message });
    const dock = dockRef.current;
    if (dock) {
      dock.classList.remove('is-invalid');
      void dock.offsetWidth;
      dock.classList.add('is-invalid');
    }
  };

  const unlockBarAfterAbort = () => {
    const scissor = scissorRef.current;
    const upper = upperBladeRef.current;
    const lower = lowerBladeRef.current;
    const tape = tapeRef.current;
    const cutGuide = cutGuideRef.current;
    const urlInput = urlInputRef.current;
    const dockActions = dockActionsRef.current;
    const t = (ms) => Math.round(ms / cutSpeed);

    if (upper && lower) {
      upper.style.transition = `transform ${t(180)}ms ease`;
      lower.style.transition = `transform ${t(180)}ms ease`;
      upper.style.transform = 'rotate(0deg)';
      lower.style.transform = 'rotate(0deg)';
    }
    if (scissor) {
      scissor.style.transition = `transform ${t(260)}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${t(200)}ms ease`;
      scissor.style.transform = 'translate(140px, -95px) rotate(-14deg)';
      scissor.style.opacity = '0';
    }
    if (cutGuide) cutGuide.style.opacity = '0';

    schedule(() => {
      if (tape) tape.classList.add('hidden');
      if (scissor) scissor.classList.add('hidden');
      if (urlInput) {
        urlInput.disabled = false;
        urlInput.style.opacity = '1';
      }
      if (dockActions) {
        dockActions.style.opacity = '1';
        dockActions.style.pointerEvents = 'auto';
      }
      onCuttingStateChange?.(false);
      setIsCutting(false);
    }, t(240));
  };

  const runAsyncSyncedScissorSequence = async (rawUrl, alias, expiresAt) => {
    setIsCutting(true);
    setErrorState(null);
    setCopied(false);
    onCuttingStateChange?.(true);

    const t = (ms) => (prefersReducedMotion() ? 40 : Math.round(ms / cutSpeed));

    const dock = dockRef.current;
    const urlInput = urlInputRef.current;
    const dockActions = dockActionsRef.current;
    const tape = tapeRef.current;
    const tapeLeft = tapeLeftRef.current;
    const tapeLeftText = tapeLeftTextRef.current;
    const tapeRight = tapeRightRef.current;
    const tapeRightText = tapeRightTextRef.current;
    const cutGuide = cutGuideRef.current;
    const cutFlash = cutFlashRef.current;
    const scissor = scissorRef.current;
    const upperBlade = upperBladeRef.current;
    const lowerBlade = lowerBladeRef.current;
    const resultOverlay = resultOverlayRef.current;
    const receiptAcc = receiptAccRef.current;

    // Close options tray & any previous receipt
    setOptionsOpen(false);
    if (receiptAcc) receiptAcc.classList.remove('is-open');
    if (resultOverlay) resultOverlay.classList.add('hidden');

    // Fire POST /api/urls immediately IN PARALLEL with Phase 1 & Phase 2
    const apiPromise = onCreateLink({
      originalUrl: rawUrl,
      customAlias: alias || undefined,
      expiresAt,
    }).then(
      (doc) => ({ ok: true, doc }),
      (err) => ({ ok: false, err })
    );

    // PHASE 1: In-Place Lock & Split (~28%)
    if (urlInput) {
      urlInput.style.opacity = '0';
      urlInput.disabled = true;
    }
    if (dockActions) {
      dockActions.style.opacity = '0.35';
      dockActions.style.pointerEvents = 'none';
    }

    const splitAt = Math.max(10, Math.min(20, Math.floor(rawUrl.length * 0.28)));
    if (tapeLeftText) tapeLeftText.textContent = rawUrl.slice(0, splitAt);
    if (tapeRightText) tapeRightText.textContent = rawUrl.slice(splitAt);

    if (tapeRight) {
      tapeRight.style.transition = 'none';
      tapeRight.style.transform = 'translate(0, 0) rotate(0deg)';
      tapeRight.style.opacity = '1';
    }
    if (cutGuide) cutGuide.style.opacity = '1';
    if (cutFlash) cutFlash.style.opacity = '0';
    if (tape) tape.classList.remove('hidden');

    // Phase 2 promise resolves after scissor finishes swooping & opening wide
    const phase2Done = new Promise((resolve) => {
      requestAnimationFrame(() => {
        const leftW = tapeLeft ? tapeLeft.offsetWidth : 120;
        if (scissor) {
          scissor.style.left = `${leftW + 32}px`;
          scissor.classList.remove('hidden');
          scissor.style.transition = 'none';
          scissor.style.opacity = '0';
          scissor.style.transform = 'translate(140px, -95px) rotate(-14deg)';
        }
        if (upperBlade && lowerBlade) {
          upperBlade.style.transition = 'none';
          lowerBlade.style.transition = 'none';
          upperBlade.style.transform = 'rotate(0deg)';
          lowerBlade.style.transform = 'rotate(0deg)';
        }

        // PHASE 2: Giant Scissor Swoop & Wide Open (±32deg)
        schedule(() => {
          if (scissor) {
            scissor.style.transition = `transform ${t(300)}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${t(160)}ms ease`;
            scissor.style.opacity = '1';
            scissor.style.transform = 'translate(0px, 0px) rotate(0deg)';
          }
          if (upperBlade && lowerBlade) {
            upperBlade.style.transition = `transform ${t(260)}ms cubic-bezier(0.34, 1.56, 0.64, 1)`;
            lowerBlade.style.transition = `transform ${t(260)}ms cubic-bezier(0.34, 1.56, 0.64, 1)`;
            upperBlade.style.transform = 'rotate(-32deg)';
            lowerBlade.style.transform = 'rotate(32deg)';
          }
          schedule(resolve, t(350));
        }, t(90));
      });
    });

    // Wait for BOTH Phase 2 AND the real backend API response
    let poiseTimer = null;
    let poiseActive = false;
    await phase2Done;

    // If API is still in flight (cold start / slow network), hold scissor poised open at cut point
    const raceWinner = await Promise.race([
      apiPromise.then(() => 'api'),
      new Promise((resolve) => setTimeout(() => resolve('wait'), 40)),
    ]);

    if (raceWinner === 'wait') {
      poiseActive = true;
      poiseTimer = setInterval(() => {
        if (!upperBlade || !lowerBlade) return;
        poiseActive = !poiseActive;
        const deg = poiseActive ? 26 : 33;
        upperBlade.style.transition = 'transform 220ms ease-in-out';
        lowerBlade.style.transition = 'transform 220ms ease-in-out';
        upperBlade.style.transform = `rotate(-${deg}deg)`;
        lowerBlade.style.transform = `rotate(${deg}deg)`;
      }, 240);
    }

    const apiResult = await apiPromise;
    if (poiseTimer) clearInterval(poiseTimer);

    // Handle server failure gracefully — retract scissor without cutting!
    if (!apiResult.ok) {
      const err = apiResult.err;
      const title =
        err.status === 409
          ? 'ALIAS TAKEN'
          : err.status === 429
          ? 'RATE LIMITED'
          : 'INVALID REQUEST';
      unlockBarAfterAbort();
      schedule(() => {
        triggerDockShake(title, err.message || 'Could not shorten URL.');
      }, t(220));
      return;
    }

    const doc = apiResult.doc;
    setSnippedDoc(doc);

    // PHASE 3: THE SNICK! (Blades slam shut 0deg + SFX + Recoil + Flash + 16 Sparks)
    if (upperBlade && lowerBlade) {
      upperBlade.style.transition = `transform ${t(100)}ms cubic-bezier(0.2, 0.9, 0.3, 1.2)`;
      lowerBlade.style.transition = `transform ${t(100)}ms cubic-bezier(0.2, 0.9, 0.3, 1.2)`;
      upperBlade.style.transform = 'rotate(0deg)';
      lowerBlade.style.transform = 'rotate(0deg)';
    }

    playScissorSnick(soundEnabled);

    if (dock) {
      dock.classList.remove('is-recoil');
      void dock.offsetWidth;
      dock.classList.add('is-recoil');
    }

    if (cutFlash) {
      cutFlash.style.opacity = '1';
      schedule(() => {
        if (cutFlash) cutFlash.style.opacity = '0';
      }, t(120));
    }

    burst16Sparks(sparksAnchorRef.current, cutSpeed);

    // PHASE 4: Physical Gravity Tail Drop & Scissor Exit
    schedule(() => {
      if (tapeRight) {
        tapeRight.style.transition = `transform ${t(480)}ms cubic-bezier(0.55, 0.06, 0.68, 0.19), opacity ${t(420)}ms ease-in`;
        tapeRight.style.transform = 'translate(16px, 115px) rotate(22deg)';
        tapeRight.style.opacity = '0';
      }
      if (cutGuide) cutGuide.style.opacity = '0';

      if (scissor) {
        scissor.style.transition = `transform ${t(360)}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${t(280)}ms ease`;
        scissor.style.transform = 'translate(160px, -60px) rotate(10deg)';
        scissor.style.opacity = '0';
      }
    }, t(120));

    // PHASE 5: In-Place Cipher Scramble + Attached Receipt Tray Unfold (0fr -> 1fr)
    schedule(() => {
      onCuttingStateChange?.(false);
      onCutSuccess?.();

      if (tape) tape.classList.add('hidden');
      if (scissor) scissor.classList.add('hidden');
      if (dockActions) dockActions.classList.add('hidden');

      const finalDisplay = formatDisplayUrl(doc);
      setDisplayShortUrl(finalDisplay);

      if (resultOverlay) resultOverlay.classList.remove('hidden');

      if (cancelScrambleRef.current) cancelScrambleRef.current();
      cancelScrambleRef.current = runCipherScramble(
        finalDisplay,
        doc.shortCode,
        (text) => setDisplayShortUrl(text),
        360
      );

      if (receiptAcc) receiptAcc.classList.add('is-open');
      setIsCutting(false);
    }, t(440));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (isCutting) return;

    const raw = originalUrl.trim();
    if (!isValidHttpUrl(raw)) {
      triggerDockShake('INVALID URL', 'Enter a valid URL starting with http:// or https://.');
      urlInputRef.current?.focus();
      return;
    }

    const alias = customAlias.trim();
    if (alias && !/^[a-zA-Z0-9_-]{3,32}$/.test(alias)) {
      triggerDockShake(
        'INVALID ALIAS',
        'Custom alias must be 3–32 characters (letters, numbers, hyphens, or underscores).'
      );
      setOptionsOpen(true);
      return;
    }

    if (customExpiry) {
      const d = new Date(customExpiry);
      if (Number.isNaN(d.getTime()) || d.getTime() <= Date.now()) {
        triggerDockShake('INVALID EXPIRY', 'Custom expiration date must be in the future.');
        setOptionsOpen(true);
        return;
      }
    }

    const expiresAt = customExpiry
      ? new Date(customExpiry).toISOString()
      : computeExpiresAtFromPreset(selectedExp, '');

    runAsyncSyncedScissorSequence(raw, alias, expiresAt);
  };

  const resetCommandBar = () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
    if (cancelScrambleRef.current) cancelScrambleRef.current();

    setSnippedDoc(null);
    setDisplayShortUrl('');
    setCopied(false);
    setErrorState(null);
    setOriginalUrl('');
    setCustomAlias('');
    setAliasStatus({ label: 'OPTIONAL', color: 'var(--muted)' });
    setCustomExpiry('');

    if (receiptAccRef.current) receiptAccRef.current.classList.remove('is-open');
    if (resultOverlayRef.current) resultOverlayRef.current.classList.add('hidden');
    if (tapeRef.current) tapeRef.current.classList.add('hidden');
    if (scissorRef.current) scissorRef.current.classList.add('hidden');

    if (dockActionsRef.current) {
      dockActionsRef.current.classList.remove('hidden');
      dockActionsRef.current.style.opacity = '1';
      dockActionsRef.current.style.pointerEvents = 'auto';
    }
    if (urlInputRef.current) {
      urlInputRef.current.disabled = false;
      urlInputRef.current.style.opacity = '1';
      setTimeout(() => urlInputRef.current?.focus(), 40);
    }
  };

  const handleSampleClick = () => {
    if (snippedDoc) {
      resetCommandBar();
      setTimeout(() => {
        setOriginalUrl(SAMPLE_LONG_URL);
        urlInputRef.current?.focus();
      }, 60);
      return;
    }
    setErrorState(null);
    setOriginalUrl(SAMPLE_LONG_URL);
    urlInputRef.current?.focus();
  };

  const handleCopy = async () => {
    if (!snippedDoc) return;
    const ok = await copyToClipboard(snippedDoc.shortUrl);
    if (!ok) {
      onNotify?.('Failed to copy link', 'crimson');
      return;
    }
    setCopied(true);
    onNotify?.(`Copied ${formatDisplayUrl(snippedDoc)}`, 'emerald');
    setTimeout(() => setCopied(false), 1600);
  };

  const handleRedirectLaunch = () => {
    if (!snippedDoc) return;
    setPlusOneKey((k) => k + 1);
    onRedirectLaunched?.(snippedDoc.id);
  };

  const savedPct = snippedDoc
    ? Math.max(
        0,
        Math.round(
          ((snippedDoc.originalUrl.length - formatDisplayUrl(snippedDoc).length) /
            snippedDoc.originalUrl.length) *
            100
        )
      )
    : 0;

  return (
    <main className="flex-1 flex flex-col justify-center px-4 sm:px-6 py-12 sm:py-20">
      <div className="w-full max-w-3xl mx-auto flex flex-col gap-6">
        {/* Editorial Headline + Compression Ratio Indicator */}
        <div>
          <h1 className="font-display font-bold text-4xl sm:text-5xl tracking-tight text-ink leading-[1.06]">
            Paste a long URL. Watch it get <span className="text-accent">snipped</span>.
          </h1>

          {/* Live Compression Ratio Bar */}
          <div className="mt-6 pt-4 border-t border-h">
            <div className="flex items-center justify-between font-mono text-[11px] text-muted mb-1.5">
              <span className="tabular-nums">
                {urlLen} CHARS → {shortLen} CHARS · -{compPct}% SHORTER
              </span>
            </div>
            <div className="w-full h-[3px] rounded-full bg-tray overflow-hidden">
              <div
                className="h-full bg-accent transition-all duration-300 ease-out"
                style={{ width: `${Math.min(100, compPct)}%` }}
              />
            </div>
          </div>
        </div>

        {/* SCULPTURAL IN-PLACE COMMAND BAR (SCISSOR CUTS DIRECTLY HERE!) */}
        <form onSubmit={handleSubmit} noValidate className="relative">
          <div ref={dockRef} className="command-dock rounded-xl">
            {/* Main Input Row (overflow: visible so Giant Scissor & Falling Tail protrude cleanly) */}
            <div className="relative flex flex-col sm:flex-row sm:items-center gap-2 p-2.5 sm:p-3 overflow-visible">
              {/* Input + In-Place Split Tape Overlay Wrapper */}
              <div className="relative flex items-center flex-1 min-w-0 gap-2.5 px-2 h-11">
                <svg
                  className="text-muted shrink-0 transition-opacity duration-150"
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                  <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
                </svg>

                {/* Standard Live Input */}
                <input
                  ref={urlInputRef}
                  type="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={originalUrl}
                  onChange={(e) => {
                    setOriginalUrl(e.target.value);
                    if (errorState) setErrorState(null);
                    dockRef.current?.classList.remove('is-invalid');
                  }}
                  placeholder="https://paste-your-long-url-here..."
                  aria-label="Long URL to shorten"
                  className="w-full py-2 bg-transparent font-mono text-sm text-ink placeholder:text-muted/55 focus:outline-none"
                />

                {/* IN-PLACE SPLIT URL TAPE OVERLAY */}
                <div
                  ref={tapeRef}
                  className="hidden absolute inset-0 left-8 right-1 flex items-center pointer-events-none overflow-visible z-20"
                >
                  {/* Left Kept Segment (~28%) */}
                  <div
                    ref={tapeLeftRef}
                    className="relative h-full flex items-center overflow-hidden whitespace-nowrap font-mono text-sm font-semibold text-ink pr-1.5"
                    style={{ maxWidth: '100%' }}
                  >
                    <span ref={tapeLeftTextRef} />
                  </div>

                  {/* Vertical Cut Seam + Flash + 16 Sparks Anchor */}
                  <div className="relative h-12 flex items-center justify-center shrink-0">
                    <div
                      ref={cutGuideRef}
                      className="h-12 border-l-2 border-dashed opacity-0 transition-opacity duration-150"
                      style={{ borderColor: 'var(--accent)' }}
                    />
                    <div
                      ref={cutFlashRef}
                      className="absolute inset-y-0 -left-[1px] w-[3px] opacity-0 pointer-events-none"
                      style={{
                        background: 'var(--accent)',
                        boxShadow: '0 0 14px var(--accent)',
                      }}
                    />
                    <div
                      ref={sparksAnchorRef}
                      className="absolute top-1/2 left-0 pointer-events-none z-40"
                    />
                  </div>

                  {/* Right Highlighted Excess Tail (Physically breaks off & falls!) */}
                  <div
                    ref={tapeRightRef}
                    className="h-8 flex items-center px-1.5 rounded-r font-mono text-sm whitespace-nowrap overflow-hidden origin-left"
                    style={{
                      background: 'color-mix(in srgb, var(--accent) 11%, transparent)',
                      color: 'var(--muted)',
                    }}
                  >
                    <span ref={tapeRightTextRef} className="truncate" />
                  </div>
                </div>

                {/* IN-PLACE SNIPPED RESULT OVERLAY (Shows after cipher scramble) */}
                <div
                  ref={resultOverlayRef}
                  className="hidden absolute inset-0 left-8 right-1 flex items-center justify-between gap-2 z-20"
                >
                  <a
                    href={snippedDoc ? snippedDoc.shortUrl : '#'}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={handleRedirectLaunch}
                    className="font-mono font-bold text-sm sm:text-base text-ink hover:text-accent transition-colors truncate"
                  >
                    {displayShortUrl || (snippedDoc ? formatDisplayUrl(snippedDoc) : '')}
                  </a>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded font-mono text-[10px] font-bold tabular-nums bg-tray text-ink border border-h">
                      -{savedPct}%
                    </span>
                    <span
                      className="px-2 py-0.5 rounded font-mono text-[10px] font-bold tracking-wide"
                      style={{
                        background: 'color-mix(in srgb, var(--emerald) 15%, transparent)',
                        color: 'var(--emerald)',
                      }}
                    >
                      SNIPPED ✓
                    </span>
                  </div>
                </div>

                {/* GIANT INDUSTRIAL VECTOR SCISSOR (Exact SVG from snip-scissor-studio.html) */}
                <svg
                  ref={scissorRef}
                  width="188"
                  height="148"
                  viewBox="0 0 220 170"
                  fill="none"
                  className="hidden absolute z-40 pointer-events-none overflow-visible"
                  style={{
                    top: '-54px',
                    left: '28%',
                    marginLeft: '-92px',
                    opacity: 0,
                    transform: 'translate(140px, -95px) rotate(-14deg)',
                  }}
                  aria-hidden="true"
                >
                  {/* Upper Blade + Lower Ring (Pivot at 92, 85) */}
                  <g
                    ref={upperBladeRef}
                    style={{ transformOrigin: '92px 85px', transform: 'rotate(0deg)' }}
                  >
                    <path
                      d="M 92 78 L 20 84 L 8 85 L 22 90 L 94 92 L 132 104 L 138 94 L 104 82 Z"
                      fill="var(--blade-fill)"
                      stroke="var(--blade-stroke)"
                      strokeWidth="1.5"
                    />
                    <line x1="16" y1="85" x2="92" y2="85" stroke="var(--accent)" strokeWidth="1.8" />
                    <line
                      x1="22"
                      y1="83"
                      x2="86"
                      y2="83"
                      stroke="var(--blade-edge)"
                      strokeWidth="1"
                      opacity="0.7"
                    />
                    <path
                      d="M 134 98 C 148 104, 162 128, 184 128 C 202 128, 212 114, 210 100 C 208 86, 192 78, 174 84 C 160 88, 148 94, 134 98 Z"
                      fill="none"
                      stroke="var(--handle-fill)"
                      strokeWidth="7"
                    />
                  </g>
                  {/* Lower Blade + Upper Ring (Pivot at 92, 85) */}
                  <g
                    ref={lowerBladeRef}
                    style={{ transformOrigin: '92px 85px', transform: 'rotate(0deg)' }}
                  >
                    <path
                      d="M 92 92 L 20 86 L 8 85 L 22 80 L 94 78 L 132 66 L 138 76 L 104 88 Z"
                      fill="var(--blade-fill)"
                      stroke="var(--blade-stroke)"
                      strokeWidth="1.5"
                    />
                    <line x1="16" y1="85" x2="92" y2="85" stroke="var(--accent)" strokeWidth="1.8" />
                    <path
                      d="M 134 72 C 148 66, 162 42, 184 42 C 202 42, 212 56, 210 70 C 208 84, 192 92, 174 86 C 160 82, 148 76, 134 72 Z"
                      fill="none"
                      stroke="var(--handle-fill)"
                      strokeWidth="7"
                    />
                  </g>
                  {/* Signal Vermilion Pivot Bolt */}
                  <circle
                    cx="92"
                    cy="85"
                    r="7.5"
                    fill="var(--accent)"
                    stroke="var(--blade-stroke)"
                    strokeWidth="1.5"
                  />
                  <line
                    x1="88"
                    y1="85"
                    x2="96"
                    y2="85"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                    strokeLinecap="square"
                  />
                </svg>
              </div>

              {/* Action Buttons (Right Side of Input Bar) */}
              <div ref={dockActionsRef} className="flex items-center justify-end gap-2 shrink-0 z-10">
                <button
                  type="button"
                  aria-expanded={optionsOpen}
                  aria-controls="options-accordion"
                  onClick={() => setOptionsOpen((v) => !v)}
                  className="h-10 px-3 rounded-lg bg-tray border border-hs hover:border-[var(--ink)] text-ink font-mono text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <svg
                    className="transition-transform duration-200"
                    style={{ transform: optionsOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                  <span>Options</span>
                </button>

                <button
                  type="submit"
                  disabled={isCutting}
                  className="h-10 px-5 rounded-lg bg-accent hover:opacity-90 active:scale-[0.98] text-white font-display font-bold text-sm tracking-tight flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <span>SNIP IT</span>
                  <span aria-hidden="true">→</span>
                </button>
              </div>
            </div>

            {/* Inline Validation / Server Error */}
            {errorState && (
              <div
                className="px-4 py-2 border-t border-h font-mono text-xs flex items-center gap-2 rounded-b-xl"
                style={{
                  color: 'var(--crimson)',
                  background: 'color-mix(in srgb, var(--crimson) 7%, transparent)',
                }}
              >
                <span className="font-bold shrink-0">{errorState.title}</span>
                <span>·</span>
                <span>{errorState.message}</span>
              </div>
            )}

            {/* Collapsible Options Tray (0fr -> 1fr) */}
            <div
              id="options-accordion"
              className={`accordion-grid border-t border-h bg-tray rounded-b-xl ${
                optionsOpen ? 'is-open' : ''
              }`}
            >
              <div className="accordion-inner">
                <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="alias-input"
                        className="font-mono text-[11px] uppercase tracking-wider text-muted"
                      >
                        Custom Alias
                      </label>
                      <span
                        className="font-mono text-[10px] font-semibold"
                        style={{ color: aliasStatus.color }}
                      >
                        {aliasStatus.label}
                      </span>
                    </div>
                    <div className="flex items-center rounded-lg bg-surface border border-hs focus-within:border-[var(--ink)] overflow-hidden">
                      <span className="px-2.5 py-1.5 bg-tray border-r border-h font-mono text-xs text-muted select-none truncate max-w-[140px]">
                        {host}/
                      </span>
                      <input
                        id="alias-input"
                        type="text"
                        maxLength={32}
                        autoComplete="off"
                        spellCheck={false}
                        value={customAlias}
                        onChange={(e) => {
                          setCustomAlias(e.target.value);
                          if (errorState) setErrorState(null);
                        }}
                        placeholder="custom-slug"
                        className="w-full px-2.5 py-1.5 bg-transparent font-mono text-xs text-ink placeholder:text-muted/50 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <span className="block font-mono text-[11px] uppercase tracking-wider text-muted mb-1.5">
                      Expiration
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="inline-flex items-center p-0.5 rounded-lg bg-surface border border-hs gap-0.5">
                        {EXPIRY_PRESETS.map((preset) => {
                          const active = selectedExp === preset.id && !customExpiry;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                setSelectedExp(preset.id);
                                setCustomExpiry('');
                                if (errorState) setErrorState(null);
                              }}
                              className="px-2.5 py-1 rounded-md font-mono text-xs transition-colors cursor-pointer"
                              style={
                                active
                                  ? {
                                      background: 'var(--ink)',
                                      color: 'var(--bg-surface)',
                                      fontWeight: 500,
                                    }
                                  : { color: 'var(--muted)' }
                              }
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        id="custom-expiry-input"
                        name="customExpiry"
                        type="datetime-local"
                        aria-label="Custom expiration date"
                        value={customExpiry}
                        onChange={(e) => {
                          setCustomExpiry(e.target.value);
                          if (errorState) setErrorState(null);
                        }}
                        className="px-2 py-1 rounded-lg bg-surface border border-hs font-mono text-[11px] text-ink focus:outline-none focus:border-[var(--ink)]"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* PHASE 5: SEAMLESS ATTACHED RECEIPT ACTION TRAY (0fr -> 1fr) */}
            <div
              ref={receiptAccRef}
              className="accordion-grid border-t border-dashed border-hs rounded-b-xl"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--bg-tray) 70%, transparent)',
              }}
            >
              <div className="accordion-inner">
                {snippedDoc && (
                  <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Left: Actions + Expiry + Destination */}
                    <div className="flex flex-col gap-3 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted">
                        <span className="px-2 py-0.5 rounded bg-surface border border-h text-ink">
                          {formatReceiptExpiry(snippedDoc)}
                        </span>
                        <span className="truncate" title={snippedDoc.originalUrl}>
                          {snippedDoc.originalUrl}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Morphing Copy Link Button */}
                        <button
                          type="button"
                          onClick={handleCopy}
                          className={`h-9 px-3.5 rounded-lg font-mono text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                            copied ? 'is-copied' : ''
                          }`}
                          style={{
                            background: copied ? 'var(--emerald)' : 'var(--ink)',
                            color: copied ? '#FFFFFF' : 'var(--bg-surface)',
                          }}
                        >
                          {copied ? (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" strokeWidth="3">
                              <path className="check-draw" d="M5 13l4 4L19 7" />
                            </svg>
                          ) : (
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="9" y="9" width="13" height="13" rx="2" />
                              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                            </svg>
                          )}
                          <span>{copied ? 'Copied' : 'Copy Link'}</span>
                        </button>

                        {/* Real Express Redirect */}
                        <a
                          href={snippedDoc.shortUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={handleRedirectLaunch}
                          className="relative h-9 px-3.5 rounded-lg bg-surface border border-hs hover:border-[var(--ink)] font-mono text-xs font-medium text-ink flex items-center gap-1.5 transition-colors"
                        >
                          {plusOneKey > 0 && (
                            <span key={plusOneKey} className="float-plus-one">
                              +1
                            </span>
                          )}
                          <span>Test Redirect</span>
                          <span className="tabular-nums px-1.5 py-0.5 rounded bg-tray border border-h text-[10px]">
                            {snippedDoc.clicks || 0}
                          </span>
                        </a>

                        {/* + Snip Another */}
                        <button
                          type="button"
                          onClick={resetCommandBar}
                          className="h-9 px-3.5 rounded-lg bg-accent hover:opacity-90 text-white font-mono text-xs font-semibold transition-opacity cursor-pointer"
                        >
                          + Snip Another
                        </button>
                      </div>
                    </div>

                    {/* Right: Compact Scannable QR Code (Always White Quiet-Zone Frame) */}
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="p-2 rounded-lg bg-white border border-hs shrink-0">
                        <img
                          src={snipApi.getQrUrl(snippedDoc.id, { format: 'svg' })}
                          alt={`QR code for ${formatDisplayUrl(snippedDoc)}`}
                          width={74}
                          height={74}
                          className="block w-[74px] h-[74px]"
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <a
                          href={snipApi.getQrUrl(snippedDoc.id, { format: 'png', download: true })}
                          download={`snip-${snippedDoc.shortCode}.png`}
                          onClick={() => onNotify?.('QR PNG downloading', 'emerald')}
                          className="px-2.5 py-1 rounded bg-surface border border-hs hover:border-[var(--ink)] font-mono text-[11px] text-ink transition-colors text-center"
                        >
                          PNG
                        </a>
                        <a
                          href={snipApi.getQrUrl(snippedDoc.id, { format: 'svg', download: true })}
                          download={`snip-${snippedDoc.shortCode}.svg`}
                          onClick={() => onNotify?.('QR SVG downloading', 'emerald')}
                          className="px-2.5 py-1 rounded bg-surface border border-hs hover:border-[var(--ink)] font-mono text-[11px] text-ink transition-colors text-center"
                        >
                          SVG
                        </a>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </form>

        {/* Quick 1-Click Sample Long URL Pill */}
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
          <div className="flex items-center gap-2">
            <span className="text-muted">Try it:</span>
            <button
              type="button"
              onClick={handleSampleClick}
              className="px-3 py-1 rounded-md bg-surface border border-h hover:border-[var(--ink)] text-ink transition-colors cursor-pointer"
            >
              Sample Long URL →
            </button>
          </div>
          <span className="text-[11px] text-muted hidden sm:inline">
            Press{' '}
            <kbd className="px-1.5 py-0.5 rounded bg-surface border border-h text-ink">Enter</kbd>{' '}
            to snip in-place
          </span>
        </div>
      </div>
    </main>
  );
}
