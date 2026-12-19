/**
 * Exact 16-particle radial spark burst, cipher scramble, and counter rollup
 * helpers ported 1:1 from snip-scissor-studio.html.
 */

export function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function burst16Sparks(anchorEl, cutSpeed = 1) {
  if (!anchorEl || prefersReducedMotion()) return;
  anchorEl.innerHTML = '';

  const dur = Math.round(320 / cutSpeed);

  for (let i = 0; i < 16; i++) {
    const s = document.createElement('span');
    const angle = (i / 16) * Math.PI * 2 + (Math.random() * 0.25 - 0.12);
    const dist = 26 + Math.random() * 40;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    const isMetallic = i % 3 === 0;
    const baseDeg = ((angle * 180) / Math.PI).toFixed(0);

    s.style.cssText = `
      position: absolute;
      width: ${isMetallic ? 7 : 10}px;
      height: 2px;
      background: ${isMetallic ? 'var(--ink)' : 'var(--accent)'};
      transform: translate(0, 0) rotate(${baseDeg}deg);
      transition: transform ${dur}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${dur}ms ease-out;
      opacity: 1;
      pointer-events: none;
    `;
    anchorEl.appendChild(s);

    requestAnimationFrame(() => {
      s.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) rotate(${(
        (angle * 180) / Math.PI +
        35
      ).toFixed(0)}deg)`;
      s.style.opacity = '0';
    });

    setTimeout(() => {
      if (s.parentNode === anchorEl) s.remove();
    }, dur + 80);
  }
}

const CIPHER_GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

export function runCipherScramble(finalDisplayUrl, slug, onUpdate, duration = 360) {
  if (prefersReducedMotion() || !slug) {
    onUpdate(finalDisplayUrl);
    return () => {};
  }

  const prefix = finalDisplayUrl.endsWith(`/${slug}`)
    ? finalDisplayUrl.slice(0, finalDisplayUrl.length - slug.length)
    : finalDisplayUrl.slice(0, Math.max(0, finalDisplayUrl.length - slug.length));

  const start = performance.now();
  let rafId = null;
  let cancelled = false;

  const tick = (now) => {
    if (cancelled) return;
    const p = Math.min(1, (now - start) / duration);
    const locked = Math.floor(p * slug.length);
    let out = prefix;
    for (let i = 0; i < slug.length; i++) {
      out +=
        i < locked
          ? slug[i]
          : CIPHER_GLYPHS[Math.floor(Math.random() * CIPHER_GLYPHS.length)];
    }
    onUpdate(out);
    if (p < 1) {
      rafId = requestAnimationFrame(tick);
    } else {
      onUpdate(finalDisplayUrl);
    }
  };

  rafId = requestAnimationFrame(tick);
  return () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
  };
}

export function runRollCounter(target, onUpdate, duration = 420) {
  const safeTarget = Number.isFinite(Number(target)) ? Number(target) : 0;
  if (prefersReducedMotion()) {
    onUpdate(safeTarget);
    return () => {};
  }

  const start = performance.now();
  let rafId = null;
  let cancelled = false;

  const frame = (now) => {
    if (cancelled) return;
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    onUpdate(Math.round(safeTarget * eased));
    if (p < 1) {
      rafId = requestAnimationFrame(frame);
    } else {
      onUpdate(safeTarget);
    }
  };

  rafId = requestAnimationFrame(frame);
  return () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
  };
}
