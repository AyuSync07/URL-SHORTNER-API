import { useEffect, useRef, useState } from 'react';
import Ola from 'ola';

/**
 * Smooth real-time numeric interpolation powered by MIT `ola`.
 * Preserves velocity when target changes rapidly and honors `prefers-reduced-motion`.
 */
export function useSmoothNumber(target, duration = 400) {
  const safeTarget = Number.isFinite(Number(target)) ? Number(target) : 0;
  const olaRef = useRef(null);
  const [display, setDisplay] = useState(safeTarget);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      olaRef.current = null;
      setDisplay(safeTarget);
      return;
    }

    if (!olaRef.current) {
      olaRef.current = Ola(safeTarget, duration);
      setDisplay(safeTarget);
      return;
    }

    olaRef.current.value = safeTarget;

    let rafId;
    const start = performance.now();
    const maxRunMs = Math.max(duration * 2.5, 900);

    const tick = (now) => {
      const current = olaRef.current ? olaRef.current.value : safeTarget;
      if (Math.abs(current - safeTarget) < 0.08 || now - start > maxRunMs) {
        setDisplay(safeTarget);
        return;
      }
      setDisplay(current);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [safeTarget, duration]);

  return display;
}
