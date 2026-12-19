import { useId, useState, useRef } from 'react';
import {
  motion,
  useReducedMotion,
  useMotionValue,
  useSpring,
  useTransform,
} from 'motion/react';
import { SNIP_SPRING, EASE_OUT_EXPO } from '../utils/motionConfig.js';

/**
 * SNIP // Sheared Link Brand Mark (MIT Free Tier - motion/react)
 * Supports 6 kinetic modes extracted from snip-logo-lab.html:
 * - "guillotine" : Entrance shear drop + blade slice + spark burst
 * - "hover"      : Magnetic Shear on hover with blade gleam sweep
 * - "loading"    : Rhythmic Forge Loader loop for POST /api/urls
 * - "forged"     : Cipher Snap pulse transitioning into emerald checkmark
 * - "parallax"   : Pointer-tracked 3D tilt with layered depth planes
 * - "loop"       : Continuous Chain-to-Check brand cycle
 */
export default function SnipLogo({
  mode = 'hover',
  size = 32,
  showWordmark = false,
  className = '',
}) {
  const reactId = useId();
  const safeId = reactId.replace(/[:]/g, '');
  const clipUpperId = `snip-u-${safeId}`;
  const clipLowerId = `snip-l-${safeId}`;
  const gleamGradId = `snip-g-${safeId}`;

  const reduced = useReducedMotion();
  const containerRef = useRef(null);
  const [isHovered, setIsHovered] = useState(false);

  // Pointer-tracked springs for Mode 05: parallax (zero re-renders on move)
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const springConfig = { stiffness: 220, damping: 24, mass: 0.5 };
  const px = useSpring(rawX, springConfig);
  const py = useSpring(rawY, springConfig);

  const rotateY = useTransform(px, [-1, 1], [-18, 18]);
  const rotateX = useTransform(py, [-1, 1], [16, -16]);
  const upperX = useTransform(px, [-1, 1], [-5.2, 0.2]);
  const upperY = useTransform(py, [-1, 1], [-5.2, 0.2]);
  const lowerX = useTransform(px, [-1, 1], [0.2, 5.2]);
  const lowerY = useTransform(py, [-1, 1], [0.2, 5.2]);
  const bladeX = useTransform(px, [-1, 1], [-2, 2]);
  const bladeY = useTransform(py, [-1, 1], [-2, 2]);
  const gleamOffset = useTransform(px, [-1, 1], [54, -14]);
  const gleamOpacity = useTransform(px, [-1, 0, 1], [0.85, 0.28, 0.85]);

  const handlePointerMove = (e) => {
    if (mode !== 'parallax' || reduced || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    rawX.set(Math.max(-1, Math.min(1, nx)));
    rawY.set(Math.max(-1, Math.min(1, ny)));
  };

  const handlePointerLeave = () => {
    setIsHovered(false);
    rawX.set(0);
    rawY.set(0);
  };

  const activeMode = reduced ? 'static' : mode;
  const wordmarkSizeClass =
    size >= 48 ? 'text-4xl' : size >= 36 ? 'text-2xl' : 'text-lg';

  return (
    <motion.div
      ref={containerRef}
      onPointerEnter={() => setIsHovered(true)}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={`inline-flex items-center gap-2.5 select-none ${className}`}
      style={activeMode === 'parallax' ? { perspective: 700 } : undefined}
    >
      <motion.div
        className="relative flex items-center justify-center shrink-0"
        style={
          activeMode === 'parallax'
            ? { rotateX, rotateY, transformStyle: 'preserve-3d' }
            : undefined
        }
      >
        <motion.svg
          key={activeMode === 'guillotine' || activeMode === 'forged' ? activeMode : 'base'}
          width={size}
          height={size}
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="overflow-visible block"
          aria-hidden="true"
          initial={
            activeMode === 'guillotine'
              ? { scaleX: 1.38 }
              : { scaleX: 1 }
          }
          animate={
            activeMode === 'loading'
              ? { scaleX: [1, 1.32, 0.96, 1] }
              : activeMode === 'loop'
              ? { scaleX: [1.26, 1, 1, 1, 1.26] }
              : activeMode === 'forged'
              ? { scaleX: [1, 0.94, 1] }
              : { scaleX: 1 }
          }
          transition={
            activeMode === 'loading'
              ? { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
              : activeMode === 'loop'
              ? { duration: 3.4, repeat: Infinity, times: [0, 0.22, 0.58, 0.88, 1], ease: 'easeInOut' }
              : activeMode === 'guillotine'
              ? { duration: 0.36, ease: EASE_OUT_EXPO }
              : activeMode === 'forged'
              ? { duration: 0.32, ease: EASE_OUT_EXPO }
              : { duration: 0.2 }
          }
        >
          <defs>
            <clipPath id={clipUpperId}>
              <polygon points="-24,-24 88,-24 -24,88" />
            </clipPath>
            <clipPath id={clipLowerId}>
              <polygon points="88,-24 88,88 -24,88" />
            </clipPath>
            <linearGradient
              id={gleamGradId}
              x1="53"
              y1="11"
              x2="11"
              y2="53"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Layer 1: Upper-Left Sheared Capsule Half */}
          <motion.g
            style={activeMode === 'parallax' ? { x: upperX, y: upperY } : undefined}
            initial={
              activeMode === 'guillotine'
                ? { x: 0, y: 0, opacity: 1 }
                : { x: -2.5, y: -2.5, opacity: 1 }
            }
            animate={
              activeMode === 'parallax'
                ? { opacity: 1 }
                : activeMode === 'hover'
                ? {
                    x: isHovered ? -4.8 : -2.5,
                    y: isHovered ? -4.8 : -2.5,
                    opacity: 1,
                  }
                : activeMode === 'guillotine'
                ? { x: -2.5, y: -2.5, opacity: 1 }
                : activeMode === 'loading'
                ? {
                    x: [-2.5, 0, -3.6, -2.5],
                    y: [-2.5, 0, -3.6, -2.5],
                    opacity: 1,
                  }
                : activeMode === 'forged'
                ? {
                    x: [-2.5, -5.2, -2.5, -2.5],
                    y: [-2.5, -5.2, -2.5, -2.5],
                    opacity: [1, 1, 0, 0],
                  }
                : activeMode === 'loop'
                ? {
                    x: [0, 0, -2.6, -2.5, 0],
                    y: [0, 0, -2.6, -2.5, 0],
                    opacity: [1, 1, 1, 0, 1],
                  }
                : { x: -2.5, y: -2.5, opacity: 1 }
            }
            transition={
              activeMode === 'loading'
                ? { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
                : activeMode === 'loop'
                ? { duration: 3.4, repeat: Infinity, times: [0, 0.22, 0.44, 0.72, 1], ease: 'easeInOut' }
                : activeMode === 'forged'
                ? { duration: 0.95, times: [0, 0.22, 0.42, 1], ease: EASE_OUT_EXPO }
                : activeMode === 'guillotine'
                ? { ...SNIP_SPRING, delay: 0.28 }
                : SNIP_SPRING
            }
          >
            <g clipPath={`url(#${clipUpperId})`}>
              <rect
                x="10"
                y="18"
                width="44"
                height="28"
                rx="14"
                stroke="var(--ink)"
                strokeWidth="6.5"
              />
              <line
                x1="22"
                y1="32"
                x2="42"
                y2="32"
                stroke="var(--ink)"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </g>
          </motion.g>

          {/* Layer 2: Lower-Right Sheared Capsule Half */}
          <motion.g
            style={activeMode === 'parallax' ? { x: lowerX, y: lowerY } : undefined}
            initial={
              activeMode === 'guillotine'
                ? { x: 0, y: 0, opacity: 1 }
                : { x: 2.5, y: 2.5, opacity: 1 }
            }
            animate={
              activeMode === 'parallax'
                ? { opacity: 1 }
                : activeMode === 'hover'
                ? {
                    x: isHovered ? 4.8 : 2.5,
                    y: isHovered ? 4.8 : 2.5,
                    opacity: 1,
                  }
                : activeMode === 'guillotine'
                ? { x: 2.5, y: 2.5, opacity: 1 }
                : activeMode === 'loading'
                ? {
                    x: [2.5, 0, 3.6, 2.5],
                    y: [2.5, 0, 3.6, 2.5],
                    opacity: 1,
                  }
                : activeMode === 'forged'
                ? {
                    x: [2.5, 5.2, 2.5, 2.5],
                    y: [2.5, 5.2, 2.5, 2.5],
                    opacity: [1, 1, 0, 0],
                  }
                : activeMode === 'loop'
                ? {
                    x: [0, 0, 2.6, 2.5, 0],
                    y: [0, 0, 2.6, 2.5, 0],
                    opacity: [1, 1, 1, 0, 1],
                  }
                : { x: 2.5, y: 2.5, opacity: 1 }
            }
            transition={
              activeMode === 'loading'
                ? { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
                : activeMode === 'loop'
                ? { duration: 3.4, repeat: Infinity, times: [0, 0.22, 0.44, 0.72, 1], ease: 'easeInOut' }
                : activeMode === 'forged'
                ? { duration: 0.95, times: [0, 0.22, 0.42, 1], ease: EASE_OUT_EXPO }
                : activeMode === 'guillotine'
                ? { ...SNIP_SPRING, delay: 0.28 }
                : SNIP_SPRING
            }
          >
            <g clipPath={`url(#${clipLowerId})`}>
              <rect
                x="10"
                y="18"
                width="44"
                height="28"
                rx="14"
                stroke="var(--ink)"
                strokeWidth="6.5"
              />
              <line
                x1="22"
                y1="32"
                x2="42"
                y2="32"
                stroke="var(--ink)"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </g>
          </motion.g>

          {/* Layer 3: Signal Vermilion 45° Razor Blade + Specular Gleam */}
          <motion.g
            style={
              activeMode === 'parallax'
                ? { x: bladeX, y: bladeY, transformOrigin: '32px 32px' }
                : { transformOrigin: '32px 32px' }
            }
            animate={
              activeMode === 'hover'
                ? { scale: isHovered ? 1.12 : 1, opacity: 1 }
                : activeMode === 'forged'
                ? { opacity: [1, 1, 0, 0], scale: [1, 1.15, 0.9, 0.9] }
                : activeMode === 'loop'
                ? { opacity: [1, 1, 1, 0, 1] }
                : { scale: 1, opacity: 1 }
            }
            transition={
              activeMode === 'forged'
                ? { duration: 0.95, times: [0, 0.22, 0.42, 1], ease: EASE_OUT_EXPO }
                : activeMode === 'loop'
                ? { duration: 3.4, repeat: Infinity, times: [0, 0.22, 0.58, 0.72, 1] }
                : SNIP_SPRING
            }
          >
            <motion.line
              x1="53"
              y1="11"
              x2="11"
              y2="53"
              stroke="var(--vermilion)"
              strokeWidth="4.5"
              strokeLinecap="square"
              initial={activeMode === 'guillotine' ? { pathLength: 0 } : { pathLength: 1 }}
              animate={
                activeMode === 'loading'
                  ? { pathLength: [1, 0, 1, 1] }
                  : activeMode === 'loop'
                  ? { pathLength: [0, 0, 1, 1, 0] }
                  : { pathLength: 1 }
              }
              transition={
                activeMode === 'loading'
                  ? { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
                  : activeMode === 'loop'
                  ? { duration: 3.4, repeat: Infinity, times: [0, 0.22, 0.44, 0.65, 1], ease: EASE_OUT_EXPO }
                  : activeMode === 'guillotine'
                  ? { duration: 0.26, delay: 0.2, ease: EASE_OUT_EXPO }
                  : { duration: 0.2 }
              }
            />

            {/* Specular Gleam Layer */}
            <motion.line
              x1="53"
              y1="11"
              x2="11"
              y2="53"
              stroke={`url(#${gleamGradId})`}
              strokeWidth="2.2"
              strokeLinecap="square"
              strokeDasharray="16 60"
              style={
                activeMode === 'parallax'
                  ? { strokeDashoffset: gleamOffset, opacity: gleamOpacity }
                  : undefined
              }
              initial={{ strokeDashoffset: 60, opacity: 0 }}
              animate={
                activeMode === 'parallax'
                  ? undefined
                  : activeMode === 'hover' && isHovered
                  ? { strokeDashoffset: [60, -20], opacity: [0, 0.95, 0] }
                  : activeMode === 'loading'
                  ? { strokeDashoffset: [60, 60, -20, -20], opacity: [0, 0, 0.95, 0] }
                  : activeMode === 'forged'
                  ? { strokeDashoffset: [60, -20], opacity: [0, 1, 0] }
                  : { strokeDashoffset: 60, opacity: 0 }
              }
              transition={
                activeMode === 'loading'
                  ? { duration: 1.35, repeat: Infinity, ease: 'easeInOut' }
                  : { duration: 0.42, ease: EASE_OUT_EXPO }
              }
            />
          </motion.g>

          {/* Layer 4: Minimalist Geometric Cut Sparks */}
          <motion.g
            style={{ transformOrigin: '32px 32px' }}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={
              activeMode === 'guillotine'
                ? { opacity: [0, 1, 0], scale: [0.85, 1.1, 1] }
                : activeMode === 'loading'
                ? { opacity: [0, 0, 1, 0], scale: [0.9, 0.9, 1.08, 1] }
                : activeMode === 'forged'
                ? { opacity: [0, 1, 0], scale: [0.85, 1.15, 1] }
                : activeMode === 'loop'
                ? { opacity: [0, 0, 1, 0, 0] }
                : { opacity: 0 }
            }
            transition={
              activeMode === 'loading'
                ? { duration: 1.35, repeat: Infinity, times: [0, 0.35, 0.55, 0.72] }
                : activeMode === 'loop'
                ? { duration: 3.4, repeat: Infinity, times: [0, 0.32, 0.42, 0.54, 1] }
                : activeMode === 'guillotine'
                ? { duration: 0.28, delay: 0.3 }
                : { duration: 0.32 }
            }
          >
            <line
              x1="47"
              y1="26"
              x2="53"
              y2="23"
              stroke="var(--vermilion)"
              strokeWidth="2.2"
              strokeLinecap="square"
            />
            <line
              x1="17"
              y1="38"
              x2="11"
              y2="41"
              stroke="var(--vermilion)"
              strokeWidth="2.2"
              strokeLinecap="square"
            />
          </motion.g>

          {/* Layer 5: Minimal Emerald Checkmark Confirmation (forged & loop modes) */}
          <motion.g
            style={{ transformOrigin: '32px 32px' }}
            initial={{ opacity: 0, scale: 0.85 }}
            animate={
              activeMode === 'forged'
                ? { opacity: [0, 0, 1, 1], scale: [0.88, 0.88, 1, 1] }
                : activeMode === 'loop'
                ? { opacity: [0, 0, 0, 1, 0], scale: [0.9, 0.9, 0.9, 1, 0.9] }
                : { opacity: 0, scale: 0.85 }
            }
            transition={
              activeMode === 'forged'
                ? { duration: 0.95, times: [0, 0.3, 0.48, 1], ease: EASE_OUT_EXPO }
                : activeMode === 'loop'
                ? { duration: 3.4, repeat: Infinity, times: [0, 0.22, 0.58, 0.72, 1], ease: EASE_OUT_EXPO }
                : { duration: 0.16 }
            }
          >
            <rect
              x="10"
              y="10"
              width="44"
              height="44"
              rx="12"
              stroke="var(--emerald)"
              strokeWidth="4"
              fill="none"
              opacity="0.24"
            />
            <motion.path
              d="M 21 33 L 29 41 L 44 24"
              stroke="var(--emerald)"
              strokeWidth="5.5"
              strokeLinecap="square"
              strokeLinejoin="miter"
              fill="none"
              initial={{ pathLength: 0 }}
              animate={
                activeMode === 'forged'
                  ? { pathLength: [0, 0, 1, 1] }
                  : activeMode === 'loop'
                  ? { pathLength: [0, 0, 0, 1, 0] }
                  : { pathLength: 0 }
              }
              transition={
                activeMode === 'forged'
                  ? { duration: 0.95, times: [0, 0.32, 0.62, 1], ease: EASE_OUT_EXPO }
                  : activeMode === 'loop'
                  ? { duration: 3.4, repeat: Infinity, times: [0, 0.22, 0.6, 0.78, 1], ease: EASE_OUT_EXPO }
                  : { duration: 0.16 }
              }
            />
          </motion.g>
        </motion.svg>
      </motion.div>

      {showWordmark && (
        <motion.span
          className={`font-display font-bold leading-none text-ink ${wordmarkSizeClass}`}
          animate={{
            letterSpacing:
              activeMode === 'hover' && isHovered ? '0.03em' : '-0.04em',
          }}
          transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
        >
          SNIP<span className="text-vermilion">.</span>
        </motion.span>
      )}
    </motion.div>
  );
}
