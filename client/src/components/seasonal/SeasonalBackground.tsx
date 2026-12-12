import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSeasonal } from '../../context/SeasonalContext.js';
import { useTheme } from '../../context/ThemeContext.js';
import type { SeasonId } from '../../utils/seasonalEngine.js';

/**
 * Hardware-friendly Interactive Seasonal Atmosphere Renderer (Six Seasons - ষড়ঋতু)
 *
 * Architecture optimized for integrated GPUs (no dedicated GPU required):
 * 1. Underlying pure CSS radial-gradients (z-0, zero filter shaders).
 * 2. Interactive nature backdrop SVG/gradients at z-[5] (monsoon river + toadstools,
 *    late-autumn trees & golden paddy that bend gently with mouse breeze, winter frost corners
 *    & mist, spring blossom boughs, Sharat river + Kash plumes, summer palm shadows).
 * 3. Single throttled 30 FPS 2D <canvas> at z-[15] handling falling particles AND
 *    gradual component-border accumulation (snow caps on outer card rims, settled leaves/petals
 *    along card sides/corners, monsoon rim droplets & extended splashes) that react immediately
 *    and clear gently when the user sweeps the mouse cursor over them.
 */
export const SeasonalBackground: React.FC = () => {
  const { isEnabled, activeSeason, isMinimalMotion } = useSeasonal();
  const { actualTheme } = useTheme();
  const [isTabInactive, setIsTabInactive] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  // Shared mouse tracker for zero-react-rerender breeze tilt + canvas interaction
  const mouseRef = useRef<{ x: number; y: number; vx: number; vy: number; active: boolean }>({
    x: -9999,
    y: -9999,
    vx: 0,
    vy: 0,
    active: false,
  });

  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsTabInactive(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    let lastX = -9999;
    let lastY = -9999;
    let lastT = performance.now();

    const onMove = (e: MouseEvent) => {
      const now = performance.now();
      const dt = Math.max(now - lastT, 8);
      if (lastX > -9000) {
        mouseRef.current.vx = Math.max(-900, Math.min(900, ((e.clientX - lastX) / dt) * 1000));
        mouseRef.current.vy = Math.max(-900, Math.min(900, ((e.clientY - lastY) / dt) * 1000));
      }
      mouseRef.current.x = e.clientX;
      mouseRef.current.y = e.clientY;
      mouseRef.current.active = true;
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = now;
    };

    const onLeave = () => {
      mouseRef.current.active = false;
      mouseRef.current.x = -9999;
      mouseRef.current.y = -9999;
      mouseRef.current.vx = 0;
      mouseRef.current.vy = 0;
    };

    window.addEventListener('mousemove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  const gradients = useMemo(() => {
    return actualTheme === 'dark'
      ? activeSeason.theme.darkGradients
      : activeSeason.theme.lightGradients;
  }, [actualTheme, activeSeason]);

  if (!isEnabled) {
    return null;
  }

  const shouldAnimateParticles = !isMinimalMotion && !isTabInactive && !prefersReducedMotion;
  const pausedClass = isTabInactive || prefersReducedMotion ? 'seasonal-paused' : '';

  return (
    <>
      {/* 1. Underlying Atmospheric Gradients (z-0, pure CSS gradients) */}
      <div
        className={`fixed inset-0 pointer-events-none overflow-hidden z-0 print:hidden select-none transition-opacity duration-700 ${pausedClass}`}
        aria-hidden="true"
      >
        {gradients.map((gradient, index) => (
          <div
            key={`seasonal-gradient-${index}`}
            className="absolute inset-0 transition-opacity duration-700"
            style={{ backgroundImage: gradient }}
          />
        ))}
      </div>

      {/* 2. Interactive Background Nature & Corner Atmospheres (Behind cards cleanly at z-[5]) */}
      <div
        className={`fixed inset-0 pointer-events-none overflow-hidden z-[5] print:hidden select-none ${pausedClass}`}
        aria-hidden="true"
      >
        <SeasonNatureBackdrop
          seasonId={activeSeason.id}
          actualTheme={actualTheme}
          minimal={isMinimalMotion || prefersReducedMotion}
          mouseRef={mouseRef}
        />
      </div>

      {/* 3. Single Unified 30 FPS Interactive Canvas (Falling Particles + Card-Edge Accumulation) */}
      {shouldAnimateParticles && (
        <SeasonalParticleCanvas
          seasonId={activeSeason.id}
          actualTheme={actualTheme}
          mouseRef={mouseRef}
        />
      )}
    </>
  );
};

/* ========================================================================= */
/* 2. Interactive Nature Silhouettes & Horizons (Mouse-Breeze Responsive)    */
/* ========================================================================= */

interface MouseTracker {
  x: number;
  y: number;
  vx: number;
  vy: number;
  active: boolean;
}

const SeasonNatureBackdrop: React.FC<{
  seasonId: SeasonId;
  actualTheme: 'dark' | 'light';
  minimal: boolean;
  mouseRef: React.MutableRefObject<MouseTracker>;
}> = ({ seasonId, actualTheme, minimal, mouseRef }) => {
  const isDark = actualTheme === 'dark';
  const breezeLayerLeftRef = useRef<HTMLDivElement>(null);
  const breezeLayerRightRef = useRef<HTMLDivElement>(null);

  // Smooth spring-damped breeze tilt for trees, paddy, kash stalks & foliage (0 React renders)
  useEffect(() => {
    if (minimal) return;
    if (
      seasonId !== 'hemanta' &&
      seasonId !== 'sharat' &&
      seasonId !== 'barsha' &&
      seasonId !== 'basanta' &&
      seasonId !== 'grishma'
    ) {
      return;
    }

    let angleL = 0;
    let angleR = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastTime < 33) return;
      lastTime = now;

      const w = window.innerWidth || 1440;
      const m = mouseRef.current;
      const windForce = m.active ? Math.max(-1, Math.min(1, m.vx / 550)) : 0;
      const proximityL = m.active && m.x < w * 0.45 ? (1 - m.x / (w * 0.45)) * 2.2 : 0;
      const proximityR = m.active && m.x > w * 0.55 ? ((m.x - w * 0.55) / (w * 0.45)) * 2.2 : 0;

      const gentleAmbient = Math.sin(now * 0.0012) * 1.4;
      const targetL = Math.max(-5.5, Math.min(5.5, gentleAmbient + windForce * (1.8 + proximityL)));
      const targetR = Math.max(-5.5, Math.min(5.5, gentleAmbient * 0.85 + windForce * (1.8 + proximityR)));

      angleL += (targetL - angleL) * 0.14;
      angleR += (targetR - angleR) * 0.14;

      if (breezeLayerLeftRef.current) {
        breezeLayerLeftRef.current.style.transform = `rotate(${angleL.toFixed(2)}deg)`;
      }
      if (breezeLayerRightRef.current) {
        breezeLayerRightRef.current.style.transform = `rotate(${angleR.toFixed(2)}deg)`;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [seasonId, minimal, mouseRef]);

  switch (seasonId) {
    case 'sheet':
      return (
        <>
          {/* Crisp icy perimeter vignette ("শীতল ও বরফের ভাইব") */}
          <div
            className="absolute inset-0"
            style={{
              background: isDark
                ? 'radial-gradient(ellipse 85% 75% at 50% 50%, transparent 58%, rgba(125, 211, 252, 0.10) 100%)'
                : 'radial-gradient(ellipse 85% 75% at 50% 50%, transparent 62%, rgba(56, 189, 248, 0.12) 100%)',
            }}
          />

          {/* Crystalline frost filigree corners */}
          <FrostCornerSvg
            className={`absolute top-0 left-0 w-44 h-44 sm:w-56 sm:h-56 ${
              isDark ? 'text-sky-200/28' : 'text-sky-600/22'
            }`}
          />
          <FrostCornerSvg
            className={`absolute top-0 right-0 w-44 h-44 sm:w-56 sm:h-56 -scale-x-100 ${
              isDark ? 'text-cyan-200/24' : 'text-sky-600/18'
            }`}
          />
          <FrostCornerSvg
            className={`hidden md:block absolute bottom-0 left-0 w-44 h-44 -scale-y-100 ${
              isDark ? 'text-sky-300/18' : 'text-sky-500/16'
            }`}
          />

          {/* Drifting cold winter dawn fog horizon */}
          {!minimal && (
            <div
              className="absolute -bottom-6 -left-1/4 w-[150%] h-36 seasonal-animated-element animate-winter-fog"
              style={{
                background: isDark
                  ? 'linear-gradient(to top, rgba(186, 230, 253, 0.14), rgba(148, 163, 184, 0.05) 55%, transparent)'
                  : 'linear-gradient(to top, rgba(186, 230, 253, 0.30), rgba(224, 242, 254, 0.12) 55%, transparent)',
              }}
            />
          )}
        </>
      );

    case 'barsha':
      return (
        <>
          {/* Raincloud top horizon */}
          <div
            className="absolute top-0 inset-x-0 h-44"
            style={{
              background: isDark
                ? 'linear-gradient(to bottom, rgba(6, 78, 59, 0.18), rgba(14, 116, 144, 0.07) 60%, transparent)'
                : 'linear-gradient(to bottom, rgba(16, 185, 129, 0.08), rgba(14, 165, 233, 0.05) 60%, transparent)',
            }}
          />

          {/* Serene Monsoon River Horizon Band ("নদীর জল ও ঢেউ") */}
          <div className="absolute bottom-0 inset-x-0 h-28 overflow-hidden">
            <svg
              viewBox="0 0 1440 120"
              preserveAspectRatio="none"
              className="w-full h-full"
            >
              <path
                d="M0 54 Q180 34 360 52 T720 48 T1080 54 T1440 46 L1440 120 L0 120 Z"
                fill={isDark ? 'rgba(14, 116, 144, 0.18)' : 'rgba(2, 132, 199, 0.09)'}
              />
              <path
                d="M0 74 Q240 58 480 76 T960 72 T1440 76 L1440 120 L0 120 Z"
                fill={isDark ? 'rgba(6, 95, 70, 0.22)' : 'rgba(13, 148, 136, 0.10)'}
              />
            </svg>
          </div>

          {/* Left Bank: Wild Monsoon Toadstools (ব্যাঙের ছাতা) & Rain-drenched Grass */}
          <div
            ref={breezeLayerLeftRef}
            style={{ transformOrigin: 'bottom left' }}
            className={`absolute -bottom-1 left-2 w-48 h-36 transition-none ${
              isDark ? 'text-emerald-300/35' : 'text-emerald-700/28'
            }`}
          >
            <ToadstoolClusterSvg />
          </div>

          {/* Right Bank: River reeds & toadstools */}
          <div
            ref={breezeLayerRightRef}
            style={{ transformOrigin: 'bottom right' }}
            className={`hidden sm:block absolute -bottom-1 right-2 w-44 h-36 -scale-x-100 ${
              isDark ? 'text-teal-300/30' : 'text-teal-700/24'
            }`}
          >
            <ToadstoolClusterSvg />
          </div>
        </>
      );

    case 'hemanta':
      return (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: isDark
                ? 'linear-gradient(to top, rgba(217, 119, 6, 0.11), transparent 32%)'
                : 'linear-gradient(to top, rgba(245, 158, 11, 0.10), transparent 30%)',
            }}
          />

          {/* Bottom-Left: Late-Autumn Tree Bough & Foliage (নড়াচড়া করা গাছগাছালি) */}
          <div
            ref={breezeLayerLeftRef}
            style={{ transformOrigin: '24px 100%' }}
            className={`absolute -bottom-2 -left-2 w-56 h-60 ${
              isDark ? 'text-amber-400/28' : 'text-amber-700/24'
            }`}
          >
            <AutumnTreeSvg />
          </div>

          {/* Bottom-Right: Swaying Ripe Golden Paddy & Shrubs (ধানের শীষ ও ঝোপ) */}
          <div
            ref={breezeLayerRightRef}
            style={{ transformOrigin: 'calc(100% - 24px) 100%' }}
            className={`hidden sm:block absolute -bottom-2 right-0 w-52 h-52 ${
              isDark ? 'text-amber-300/30' : 'text-amber-800/24'
            }`}
          >
            <GoldenPaddySvg />
          </div>
        </>
      );

    case 'basanta':
      return (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: isDark
                ? 'radial-gradient(circle at 8% 12%, rgba(244, 63, 94, 0.09), transparent 42%), radial-gradient(circle at 92% 88%, rgba(16, 185, 129, 0.07), transparent 40%)'
                : 'radial-gradient(circle at 8% 12%, rgba(244, 63, 94, 0.06), transparent 44%), radial-gradient(circle at 92% 88%, rgba(16, 185, 129, 0.05), transparent 42%)',
            }}
          />
          {/* Left Spring Palash/Shimul Blossom Branch */}
          <div
            ref={breezeLayerLeftRef}
            style={{ transformOrigin: '0px 10px' }}
            className={`hidden sm:block absolute top-0 left-0 w-56 h-44 ${
              isDark ? 'text-rose-400/25' : 'text-rose-600/20'
            }`}
          >
            <SpringBranchSvg />
          </div>
        </>
      );

    case 'grishma':
      return (
        <>
          {/* Warm Diagonal Golden Sunbeams */}
          <div
            className={`absolute -top-24 -right-24 w-[620px] h-[620px] seasonal-animated-element ${
              minimal ? '' : 'animate-seasonal-sun-breathe'
            }`}
            style={{
              background: isDark
                ? 'conic-gradient(from 200deg at 88% 12%, transparent 0deg, rgba(251, 191, 36, 0.11) 18deg, transparent 34deg, rgba(245, 158, 11, 0.09) 52deg, transparent 74deg, rgba(251, 191, 36, 0.07) 95deg, transparent 120deg)'
                : 'conic-gradient(from 200deg at 88% 12%, transparent 0deg, rgba(245, 158, 11, 0.09) 18deg, transparent 34deg, rgba(217, 119, 6, 0.07) 52deg, transparent 74deg, rgba(245, 158, 11, 0.05) 95deg, transparent 120deg)',
              maskImage: 'radial-gradient(circle at 85% 15%, black 15%, transparent 72%)',
              WebkitMaskImage: 'radial-gradient(circle at 85% 15%, black 15%, transparent 72%)',
            }}
          />
          {/* Gentle Summer Palm Silhouette Shadow at Bottom Left */}
          <div
            ref={breezeLayerLeftRef}
            style={{ transformOrigin: 'bottom left' }}
            className={`hidden md:block absolute -bottom-2 -left-2 w-48 h-48 ${
              isDark ? 'text-amber-300/14' : 'text-amber-700/12'
            }`}
          >
            <PalmShadowSvg />
          </div>
        </>
      );

    case 'sharat':
      return (
        <>
          {!minimal && (
            <>
              <div
                className="hidden sm:block absolute top-6 left-0 w-80 h-20 animate-seasonal-cloud seasonal-animated-element"
                style={{
                  animationDuration: '68s',
                  animationDelay: '-12s',
                  background: isDark
                    ? 'radial-gradient(closest-side, rgba(224, 242, 254, 0.11), rgba(186, 230, 253, 0.03) 65%, transparent)'
                    : 'radial-gradient(closest-side, rgba(14, 165, 233, 0.11), rgba(186, 230, 253, 0.04) 65%, transparent)',
                }}
              />
              <div
                className="hidden md:block absolute top-16 left-0 w-[26rem] h-24 animate-seasonal-cloud seasonal-animated-element"
                style={{
                  animationDuration: '92s',
                  animationDelay: '-42s',
                  background: isDark
                    ? 'radial-gradient(closest-side, rgba(255, 255, 255, 0.09), rgba(224, 242, 254, 0.02) 65%, transparent)'
                    : 'radial-gradient(closest-side, rgba(56, 189, 248, 0.10), rgba(224, 242, 254, 0.03) 65%, transparent)',
                }}
              />
            </>
          )}

          {/* Autumn River Horizon */}
          <div className="absolute bottom-0 inset-x-0 h-20 overflow-hidden">
            <svg viewBox="0 0 1440 80" preserveAspectRatio="none" className="w-full h-full">
              <path
                d="M0 36 Q280 20 560 36 T1120 34 T1440 32 L1440 80 L0 80 Z"
                fill={isDark ? 'rgba(56, 189, 248, 0.09)' : 'rgba(14, 165, 233, 0.07)'}
              />
            </svg>
          </div>

          {/* Interactive Mouse-Swaying Kashful Stalks (কাশফুল) */}
          <div
            ref={breezeLayerRightRef}
            style={{ transformOrigin: 'bottom center' }}
            className={`hidden sm:block absolute -bottom-2 right-5 w-44 h-56 ${
              isDark ? 'text-sky-100/32' : 'text-sky-700/26'
            }`}
          >
            <svg viewBox="0 0 120 160" fill="none" className="w-full h-full">
              <path d="M72 160 Q68 95 54 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              <path
                d="M54 18 Q40 24 31 32 M55 24 Q70 28 79 34 M56 34 Q38 42 30 51 M57 44 Q74 49 82 58 M59 56 Q44 64 36 74 M60 66 Q76 72 84 82"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                opacity="0.85"
              />
              <path d="M92 160 Q95 108 102 44" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" opacity="0.7" />
              <path
                d="M102 44 Q89 50 82 58 M102 52 Q114 57 118 64 M101 62 Q88 68 83 76 M100 72 Q112 78 117 86"
                stroke="currentColor"
                strokeWidth="1.15"
                strokeLinecap="round"
                opacity="0.65"
              />
            </svg>
          </div>
        </>
      );

    default:
      return null;
  }
};

/* ---------- Clean Minimalist Vector Nature SVGs (Zero Filter Cost) ---------- */

const FrostCornerSvg: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg viewBox="0 0 180 180" fill="none" className={className}>
    <g stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 0 L78 78 M0 32 L54 16 M32 0 L16 54" strokeWidth="1.2" opacity="0.75" />
      <path d="M24 24 L42 6 M24 24 L6 42 M46 46 L68 38 M46 46 L38 68" strokeWidth="1" opacity="0.65" />
      <path d="M0 84 L38 68 M84 0 L68 38" strokeWidth="0.9" opacity="0.5" />
      <path d="M62 62 L78 60 M62 62 L60 78" strokeWidth="0.9" opacity="0.55" />
      <g transform="translate(94 26)" strokeWidth="0.95" opacity="0.65">
        <line x1="-7" y1="0" x2="7" y2="0" />
        <line x1="0" y1="-7" x2="0" y2="7" />
        <line x1="-5" y1="-5" x2="5" y2="5" />
        <line x1="-5" y1="5" x2="5" y2="-5" />
      </g>
      <g transform="translate(26 98)" strokeWidth="0.95" opacity="0.6">
        <line x1="-6" y1="0" x2="6" y2="0" />
        <line x1="0" y1="-6" x2="0" y2="6" />
        <line x1="-4" y1="-4" x2="4" y2="4" />
        <line x1="-4" y1="4" x2="4" y2="-4" />
      </g>
      <circle cx="118" cy="14" r="1.4" fill="currentColor" stroke="none" opacity="0.5" />
      <circle cx="16" cy="126" r="1.3" fill="currentColor" stroke="none" opacity="0.45" />
      <circle cx="72" cy="72" r="1.2" fill="currentColor" stroke="none" opacity="0.45" />
    </g>
  </svg>
);

const ToadstoolClusterSvg: React.FC = () => (
  <svg viewBox="0 0 180 120" fill="none" className="w-full h-full">
    {/* Riverbank wild blades */}
    <path d="M16 120 Q22 76 12 46 M26 120 Q36 82 42 52 M48 120 Q52 88 64 66" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
    {/* Tall Toadstool (ব্যাঙের ছাতা ১) */}
    <path d="M84 120 Q85 90 82 68" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" opacity="0.75" />
    <path d="M62 70 C62 50 104 50 104 70 Q83 74 62 70 Z" fill="currentColor" opacity="0.6" />
    <circle cx="76" cy="61" r="2.2" fill="white" opacity="0.5" />
    <circle cx="88" cy="59" r="1.8" fill="white" opacity="0.5" />
    <circle cx="94" cy="64" r="1.4" fill="white" opacity="0.45" />
    {/* Companion Smaller Toadstool (ব্যাঙের ছাতা ২) */}
    <path d="M114 120 Q116 100 118 86" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
    <path d="M104 88 C105 74 132 74 132 88 Q118 91 104 88 Z" fill="currentColor" opacity="0.5" />
    <circle cx="115" cy="82" r="1.5" fill="white" opacity="0.45" />
    {/* Subtle lily pad & water ring */}
    <ellipse cx="148" cy="110" rx="14" ry="4" stroke="currentColor" strokeWidth="1.1" opacity="0.55" />
  </svg>
);

const AutumnTreeSvg: React.FC = () => (
  <svg viewBox="0 0 200 220" fill="none" className="w-full h-full">
    {/* Slanted riverside trunk & boughs */}
    <path d="M18 220 Q22 145 36 84 Q42 58 64 34" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" opacity="0.65" />
    <path d="M31 124 Q64 98 106 88" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" opacity="0.55" />
    <path d="M36 92 Q68 62 92 48" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.5" />
    <path d="M26 164 Q58 148 84 142" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" opacity="0.45" />
    {/* Organic foliage canopy clusters */}
    <ellipse cx="64" cy="34" rx="22" ry="13" fill="currentColor" opacity="0.32" transform="rotate(-14 64 34)" />
    <ellipse cx="96" cy="52" rx="18" ry="11" fill="currentColor" opacity="0.28" transform="rotate(10 96 52)" />
    <ellipse cx="110" cy="88" rx="20" ry="12" fill="currentColor" opacity="0.25" transform="rotate(-8 110 88)" />
    <ellipse cx="86" cy="140" rx="15" ry="9" fill="currentColor" opacity="0.22" transform="rotate(8 86 140)" />
    {/* Small hanging autumn leaves */}
    <path d="M126 94 Q132 100 124 108 Q119 100 126 94 Z" fill="currentColor" opacity="0.48" />
    <path d="M84 62 Q90 68 82 76 Q77 68 84 62 Z" fill="currentColor" opacity="0.42" />
  </svg>
);

const GoldenPaddySvg: React.FC = () => (
  <svg viewBox="0 0 180 180" fill="none" className="w-full h-full">
    {/* Stalk 1 */}
    <path d="M148 180 Q142 110 118 42" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.68" />
    <path d="M118 42 Q108 52 104 64 M120 48 Q128 58 124 70 M124 62 Q112 72 110 84 M128 70 Q138 80 132 92" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" opacity="0.58" />
    {/* Stalk 2 */}
    <path d="M122 180 Q114 128 92 72" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.58" />
    <path d="M92 72 Q82 82 80 94 M95 80 Q104 88 100 100 M99 94 Q89 102 88 114" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.5" />
    {/* Shrub grass blades */}
    <path d="M164 180 Q158 140 168 114 M134 180 Q136 146 146 126" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.45" />
  </svg>
);

const SpringBranchSvg: React.FC = () => (
  <svg viewBox="0 0 200 160" fill="none" className="w-full h-full">
    <path d="M0 14 Q68 24 128 62 Q154 78 176 84" stroke="currentColor" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
    <path d="M68 29 Q94 16 118 22" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.45" />
    <circle cx="118" cy="22" r="5" fill="currentColor" opacity="0.4" />
    <circle cx="128" cy="62" r="6" fill="currentColor" opacity="0.45" />
    <circle cx="172" cy="83" r="4.5" fill="currentColor" opacity="0.38" />
    <circle cx="72" cy="34" r="4" fill="currentColor" opacity="0.32" />
  </svg>
);

const PalmShadowSvg: React.FC = () => (
  <svg viewBox="0 0 180 180" fill="none" className="w-full h-full">
    <path d="M0 180 Q32 126 78 86" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" opacity="0.45" />
    <path d="M78 86 Q104 68 140 76 M78 86 Q100 94 126 114 M78 86 Q76 54 94 34 M78 86 Q52 60 32 58" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.4" />
  </svg>
);

/* ========================================================================= */
/* 3. Interactive Canvas Engine + Component-Rim Accumulation & Hover Clear   */
/* ========================================================================= */

interface Particle {
  kind:
    | 'snow-dust'
    | 'snow-crystal'
    | 'rain'
    | 'ripple'
    | 'petal'
    | 'pollen'
    | 'sun-mote'
    | 'kash-wisp'
    | 'leaf'
    | 'firefly'
    | 'spark-burst';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  freq: number;
  rot: number;
  vRot: number;
  color: string;
  secondary?: string;
  life?: number;
}

interface CardRimSurface {
  el: HTMLElement;
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  buckets: number[]; // Accumulation values along top edge (snow drift / dew wetness)
}

interface SettledEdgeItem {
  kind: 'leaf' | 'petal' | 'kash' | 'droplet';
  surfaceIdx: number;
  offsetX: number; // Offset relative to surface.left (clamped to side/corner edges)
  sideOffset: number; // Vertical offset relative to surface.top
  size: number;
  rot: number;
  color: string;
  secondary?: string;
  alpha: number;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

const BUCKET_STEP = 16;

function collectCardSurfaces(): CardRimSurface[] {
  const candidates = Array.from(
    document.querySelectorAll<HTMLElement>(
      'header.glass-panel, aside .glass-panel, main .bento-card, main .glass-panel, main section.rounded-2xl, main > div > .rounded-2xl.border, main > div > div > .rounded-2xl.border, main .grid > div > .rounded-2xl.border, .w-full.max-w-4xl > div.rounded-3xl'
    )
  );

  // Exclude nested candidates inside another already-captured surface so text stays completely clean
  const selected: HTMLElement[] = [];
  for (const el of candidates) {
    if (selected.some((parent) => parent !== el && parent.contains(el))) {
      continue;
    }
    const r = el.getBoundingClientRect();
    if (r.width >= 160 && r.height >= 48) {
      selected.push(el);
    }
  }

  return selected.slice(0, 24).map((el) => {
    const r = el.getBoundingClientRect();
    const bucketCount = Math.max(4, Math.floor((r.width - 20) / BUCKET_STEP));
    return {
      el,
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      buckets: new Array<number>(bucketCount).fill(0),
    };
  });
}

function createSeasonalParticles(
  seasonId: SeasonId,
  width: number,
  height: number,
  isDark: boolean
): Particle[] {
  const particles: Particle[] = [];

  if (seasonId === 'sheet') {
    const lightSnowPalette = ['#7dd3fc', '#93c5fd', '#a5b4fc'];
    for (let i = 0; i < 30; i++) {
      particles.push({
        kind: 'snow-dust',
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(-5, 5),
        vy: rand(18, 36),
        size: rand(1.1, 2.4),
        alpha: isDark ? rand(0.32, 0.58) : rand(0.28, 0.46),
        phase: rand(0, Math.PI * 2),
        freq: rand(0.8, 1.5),
        rot: 0,
        vRot: 0,
        color: isDark
          ? i % 3 === 0
            ? '#bae6fd'
            : '#f0f9ff'
          : lightSnowPalette[i % lightSnowPalette.length],
      });
    }
    for (let i = 0; i < 10; i++) {
      particles.push({
        kind: 'snow-crystal',
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(-4, 4),
        vy: rand(19, 32),
        size: rand(5.2, 8.8),
        alpha: isDark ? rand(0.28, 0.48) : rand(0.24, 0.40),
        phase: rand(0, Math.PI * 2),
        freq: rand(0.6, 1.1),
        rot: rand(0, Math.PI),
        vRot: rand(-0.35, 0.35),
        color: isDark ? '#e0f2fe' : lightSnowPalette[i % lightSnowPalette.length],
      });
    }
  } else if (seasonId === 'barsha') {
    for (let i = 0; i < 40; i++) {
      particles.push({
        kind: 'rain',
        x: rand(-40, width + 40),
        y: rand(0, height),
        vx: 76,
        vy: rand(460, 640),
        size: rand(16, 30),
        alpha: isDark ? rand(0.22, 0.46) : rand(0.18, 0.36),
        phase: 0,
        freq: 0,
        rot: 0,
        vRot: 0,
        color: isDark ? '#7dd3fc' : '#0284c7',
      });
    }
    // Extended higher monsoon water ripples spanning bottom river horizon (height - 8px .. height - 108px)
    for (let i = 0; i < 11; i++) {
      particles.push({
        kind: 'ripple',
        x: rand(40, width - 40),
        y: height - rand(8, 108),
        vx: 0,
        vy: 0,
        size: rand(2, 24),
        alpha: rand(0.26, 0.56),
        phase: rand(0, 1),
        freq: rand(0.5, 0.95),
        rot: 0,
        vRot: 0,
        color: isDark ? '#38bdf8' : '#0284c7',
      });
    }
  } else if (seasonId === 'basanta') {
    const petalColors = isDark
      ? ['#fb7185', '#f43f5e', '#fda4af', '#fb923c']
      : ['#e11d48', '#f43f5e', '#fb7185', '#ea580c'];
    for (let i = 0; i < 16; i++) {
      particles.push({
        kind: 'petal',
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(10, 26),
        vy: rand(24, 42),
        size: rand(5.5, 8.5),
        alpha: isDark ? rand(0.36, 0.62) : rand(0.30, 0.50),
        phase: rand(0, Math.PI * 2),
        freq: rand(1.1, 2.0),
        rot: rand(0, Math.PI * 2),
        vRot: rand(-0.9, 0.9),
        color: petalColors[i % petalColors.length],
      });
    }
    for (let i = 0; i < 10; i++) {
      particles.push({
        kind: 'pollen',
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(14, 28),
        vy: rand(-12, 8),
        size: rand(1.1, 2.2),
        alpha: isDark ? rand(0.25, 0.5) : rand(0.2, 0.42),
        phase: rand(0, Math.PI * 2),
        freq: rand(1.0, 1.8),
        rot: 0,
        vRot: 0,
        color: isDark ? '#fde68a' : '#d97706',
      });
    }
  } else if (seasonId === 'grishma') {
    for (let i = 0; i < 24; i++) {
      particles.push({
        kind: 'sun-mote',
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(-6, 10),
        vy: rand(-18, -8),
        size: rand(1.2, 3.0),
        alpha: isDark ? rand(0.26, 0.58) : rand(0.22, 0.46),
        phase: rand(0, Math.PI * 2),
        freq: rand(0.8, 1.6),
        rot: 0,
        vRot: 0,
        color: isDark ? '#fbbf24' : '#d97706',
      });
    }
  } else if (seasonId === 'sharat') {
    for (let i = 0; i < 14; i++) {
      particles.push({
        kind: 'kash-wisp',
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(22, 38),
        vy: rand(10, 22),
        size: rand(6, 9),
        alpha: isDark ? rand(0.35, 0.65) : rand(0.28, 0.52),
        phase: rand(0, Math.PI * 2),
        freq: rand(0.9, 1.6),
        rot: rand(-0.4, 0.4),
        vRot: rand(-0.25, 0.25),
        color: isDark ? '#f8fafc' : '#0284c7',
      });
    }
  } else if (seasonId === 'hemanta') {
    const leafColors = isDark
      ? ['#fbbf24', '#f59e0b', '#d97706']
      : ['#d97706', '#b45309', '#c2410c'];
    for (let i = 0; i < 16; i++) {
      particles.push({
        kind: 'leaf',
        x: rand(0, width),
        y: rand(0, height),
        vx: rand(-8, 14),
        vy: rand(20, 36),
        size: rand(7.2, 11.0),
        alpha: isDark ? rand(0.38, 0.62) : rand(0.32, 0.54),
        phase: rand(0, Math.PI * 2),
        freq: rand(0.9, 1.6),
        rot: rand(0, Math.PI * 2),
        vRot: rand(-0.7, 0.7),
        color: leafColors[i % leafColors.length],
        secondary: isDark ? '#78350f' : '#451a03',
      });
    }
    for (let i = 0; i < 14; i++) {
      particles.push({
        kind: 'firefly',
        x: rand(0, width),
        y: rand(height * 0.35, height),
        vx: rand(-10, 10),
        vy: rand(-14, -5),
        size: rand(1.4, 2.6),
        alpha: isDark ? rand(0.35, 0.72) : rand(0.24, 0.48),
        phase: rand(0, Math.PI * 2),
        freq: rand(1.5, 2.8),
        rot: 0,
        vRot: 0,
        color: isDark ? '#fde047' : '#d97706',
      });
    }
  }

  return particles;
}

function drawCrystalSnowflake(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = (i * Math.PI) / 3;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.moveTo(0, 0);
    ctx.lineTo(cos * r, sin * r);

    const bx = cos * r * 0.62;
    const by = sin * r * 0.62;
    const branchLen = r * 0.32;
    const a1 = angle + Math.PI / 4;
    const a2 = angle - Math.PI / 4;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a1) * branchLen, by + Math.sin(a1) * branchLen);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a2) * branchLen, by + Math.sin(a2) * branchLen);
  }
  ctx.stroke();
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: string,
  secondary: string | undefined,
  alpha: number,
  roll: number
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.scale(roll, 1);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.quadraticCurveTo(size * 0.62, 0, 0, size);
  ctx.quadraticCurveTo(-size * 0.62, 0, 0, -size);
  ctx.fill();
  if (secondary) {
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 0.7;
    ctx.globalAlpha = alpha * 0.55;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.78);
    ctx.lineTo(0, size * 0.78);
    ctx.stroke();
  }
}

function drawPetal(
  ctx: CanvasRenderingContext2D,
  size: number,
  color: string,
  alpha: number,
  flutter: number
): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.scale(1, flutter);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.bezierCurveTo(size * 0.9, -size * 0.25, size * 0.75, size * 0.85, 0, size);
  ctx.bezierCurveTo(-size * 0.75, size * 0.75, -size * 0.85, -size * 0.2, 0, -size);
  ctx.fill();
}

const SeasonalParticleCanvas: React.FC<{
  seasonId: SeasonId;
  actualTheme: 'dark' | 'light';
  mouseRef: React.MutableRefObject<MouseTracker>;
}> = ({ seasonId, actualTheme, mouseRef }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const isDark = actualTheme === 'dark';
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    const configureCanvasSize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    configureCanvasSize();
    const particles = createSeasonalParticles(seasonId, width, height, isDark);
    const bursts: Particle[] = [];
    const settledItems: SettledEdgeItem[] = [];
    let surfaces = collectCardSurfaces();

    // Seed gentle subtle initial winter corner frost / autumn corner & side leaves (prioritize initially visible cards)
    if (seasonId === 'sheet') {
      for (const s of surfaces) {
        const len = s.buckets.length;
        for (let b = 0; b < len; b++) {
          const edgeRatio = Math.abs(b / Math.max(1, len - 1) - 0.5) * 2; // 1 at corners, 0 at center
          if (edgeRatio > 0.62) {
            s.buckets[b] = rand(1.6, 4.4) * ((edgeRatio - 0.62) / 0.38);
          }
        }
      }
    } else if (seasonId === 'hemanta' && surfaces.length > 0) {
      const leafPalette = isDark ? ['#fbbf24', '#f59e0b', '#d97706'] : ['#d97706', '#b45309'];
      const seedCount = Math.min(surfaces.length * 2, 14);
      for (let i = 0; i < seedCount; i++) {
        const idx = i % surfaces.length;
        const s = surfaces[idx];
        const nearRight = i % 2 === 1;
        const onVerticalSide = i % 3 === 0 && s.bottom - s.top > 110;
        settledItems.push({
          kind: 'leaf',
          surfaceIdx: idx,
          offsetX: onVerticalSide
            ? nearRight
              ? s.width + 2
              : -2
            : nearRight
            ? s.width - rand(14, 44)
            : rand(14, 44),
          sideOffset: onVerticalSide ? rand(24, Math.min(120, s.bottom - s.top - 24)) : -2,
          size: rand(6.5, 9),
          rot: nearRight ? rand(0.3, 1.1) : rand(-1.1, -0.3),
          color: leafPalette[i % leafPalette.length],
          secondary: isDark ? '#78350f' : '#451a03',
          alpha: isDark ? 0.68 : 0.56,
        });
      }
    }

    // Track scroll activity for 60Hz+ live sync while scrolling without any 220ms lag
    let scrollActiveUntil = 0;
    let lastScrollY = window.scrollY;
    let lastScrollX = window.scrollX;

    const handleScroll = () => {
      scrollActiveUntil = performance.now() + 200;
    };

    // Refresh DOM surface collection ONLY on resize or DOM structure changes (routes/tabs/cards)
    let refreshTimer: number | null = null;
    const scheduleSurfaceRefresh = () => {
      if (refreshTimer !== null) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        const fresh = collectCardSurfaces();
        // Preserve winter snow & settled indices cleanly via DOM node identity first
        const oldIndexMap = new Map<HTMLElement, number>();
        for (let i = 0; i < surfaces.length; i++) {
          oldIndexMap.set(surfaces[i].el, i);
        }

        const remappedIndices = new Map<number, number>();
        for (let newIdx = 0; newIdx < fresh.length; newIdx++) {
          const f = fresh[newIdx];
          const oldIdx = oldIndexMap.get(f.el);
          if (oldIdx !== undefined) {
            remappedIndices.set(oldIdx, newIdx);
            if (surfaces[oldIdx].buckets.length === f.buckets.length) {
              f.buckets = surfaces[oldIdx].buckets;
            }
          }
        }
        surfaces = fresh;

        for (let i = settledItems.length - 1; i >= 0; i--) {
          const nextIdx = remappedIndices.get(settledItems[i].surfaceIdx);
          if (nextIdx === undefined || nextIdx >= surfaces.length) {
            settledItems.splice(i, 1);
          } else {
            settledItems[i].surfaceIdx = nextIdx;
          }
        }
      }, 120);
    };

    const handleResize = () => {
      configureCanvasSize();
      scheduleSurfaceRefresh();
    };
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });

    const observer = new MutationObserver(() => {
      scheduleSurfaceRefresh();
    });
    const mainRoot = document.getElementById('root') || document.body;
    observer.observe(mainRoot, { childList: true, subtree: true });

    let rafId = 0;
    let lastRenderTs = performance.now();
    const TARGET_STEP_MS = 1000 / 30; // Idle 30 FPS; automatically boosts to native VSync during scroll!

    const syncSurfaceRects = () => {
      for (let i = 0; i < surfaces.length; i++) {
        const s = surfaces[i];
        if (!s.el.isConnected) continue;
        const r = s.el.getBoundingClientRect();
        s.left = r.left;
        s.top = r.top;
        s.right = r.right;
        s.bottom = r.bottom;
        s.width = r.width;
      }
    };

    const renderFrame = (now: number) => {
      rafId = requestAnimationFrame(renderFrame);
      const curScrollY = window.scrollY;
      const curScrollX = window.scrollX;
      if (curScrollY !== lastScrollY || curScrollX !== lastScrollX) {
        scrollActiveUntil = now + 200;
        lastScrollY = curScrollY;
        lastScrollX = curScrollX;
      }

      const isScrollingNow = now < scrollActiveUntil;
      const elapsedMs = now - lastRenderTs;
      if (!isScrollingNow && elapsedMs < TARGET_STEP_MS) return;

      // Sync exact live viewport rects for all mounted cards synchronously in the paint frame
      syncSurfaceRects();

      lastRenderTs = now;
      const dt = Math.min(elapsedMs / 1000, 0.1);
      const tSec = now * 0.001;
      const mouse = mouseRef.current;

      ctx.clearRect(0, 0, width, height);

      // ----- A. Winter Snow Accumulation Caps & Hover Brush-Off -----
      if (seasonId === 'sheet') {
        for (let sIdx = 0; sIdx < surfaces.length; sIdx++) {
          const surf = surfaces[sIdx];
          if (!surf.el.isConnected || surf.bottom < -20 || surf.top > height + 20) continue;
          const len = surf.buckets.length;
          let hasSnow = false;

          for (let b = 0; b < len; b++) {
            const bx = surf.left + 10 + b * BUCKET_STEP + BUCKET_STEP * 0.5;
            const by = surf.top;

            // Mouse sweep brushes snow off into sparkling burst particles!
            if (mouse.active && surf.buckets[b] > 0.2) {
              const dx = mouse.x - bx;
              const dy = mouse.y - by;
              if (dx * dx + dy * dy < 68 * 68) {
                const cleared = surf.buckets[b];
                surf.buckets[b] = Math.max(0, surf.buckets[b] - dt * 16);
                if (cleared > 1.2 && bursts.length < 48 && Math.random() < 0.45) {
                  bursts.push({
                    kind: 'spark-burst',
                    x: bx + rand(-6, 6),
                    y: by - rand(1, 5),
                    vx: rand(-55, 55) + mouse.vx * 0.14,
                    vy: rand(-48, -14),
                    size: rand(1.1, 2.3),
                    alpha: 0.78,
                    phase: 0,
                    freq: 0,
                    rot: 0,
                    vRot: 0,
                    color: isDark ? '#e0f2fe' : '#7dd3fc',
                    life: rand(0.32, 0.65),
                  });
                }
              }
            }

            if (surf.buckets[b] > 0.25) hasSnow = true;
          }

          // Render soft organic scalloped snowdrift ridge cleanly ON/ABOVE outer top border
          if (hasSnow) {
            ctx.save();
            ctx.fillStyle = isDark ? 'rgba(224, 242, 254, 0.72)' : 'rgba(224, 242, 254, 0.90)';
            ctx.strokeStyle = isDark ? 'rgba(186, 230, 253, 0.35)' : 'rgba(147, 197, 253, 0.55)';
            ctx.lineWidth = 0.75;

            // Left & right side-corner scalloped frost mounds + outer corner vertical frost rim (leaves card center & text crisp!)
            const cornerSpan = Math.max(2, Math.floor(len * 0.24));
            const drawCornerCap = (startIdx: number, endIdx: number, isLeft: boolean) => {
              if (endIdx < startIdx) return;
              const startX = Math.max(surf.left + 8, surf.left + 8 + startIdx * BUCKET_STEP);
              const endX = Math.min(surf.right - 8, surf.left + 8 + (endIdx + 1) * BUCKET_STEP);

              ctx.beginPath();
              ctx.moveTo(startX, surf.top + 0.5);
              for (let b = startIdx; b <= endIdx; b++) {
                const bx = surf.left + 8 + b * BUCKET_STEP + BUCKET_STEP * 0.5;
                const h = surf.buckets[b];
                ctx.lineTo(bx, surf.top + 0.5 - h);
              }
              ctx.lineTo(endX, surf.top + 0.5);
              ctx.closePath();
              ctx.fill();
              ctx.stroke();

              // Taper outer side vertical rim frost ribbon cleanly along outside edge
              const outerPeak = surf.buckets[isLeft ? 0 : len - 1];
              if (outerPeak > 1.2) {
                const vx = isLeft ? surf.left - 0.5 : surf.right + 0.5;
                const dir = isLeft ? -1 : 1;
                const dropH = Math.min(34, outerPeak * 5.2);
                ctx.beginPath();
                ctx.moveTo(vx, surf.top + 8);
                ctx.quadraticCurveTo(vx + dir * Math.min(4.2, outerPeak * 0.75), surf.top + 8 + dropH * 0.45, vx, surf.top + 8 + dropH);
                ctx.closePath();
                ctx.fill();
              }
            };

            drawCornerCap(0, cornerSpan, true);
            drawCornerCap(Math.max(cornerSpan + 1, len - 1 - cornerSpan), len - 1, false);

            // Delicate outer corner icicle tips when corner drift >= 2.6px
            for (let b = 0; b < len; b += 3) {
              const h = surf.buckets[b];
              const edgeBias = Math.abs(b / Math.max(1, len - 1) - 0.5) * 2;
              if (h > 2.6 && edgeBias > 0.74) {
                const ix = surf.left + 8 + b * BUCKET_STEP + BUCKET_STEP * 0.5;
                ctx.fillStyle = isDark ? 'rgba(186, 230, 253, 0.58)' : 'rgba(125, 211, 252, 0.62)';
                ctx.beginPath();
                ctx.moveTo(ix - 1.8, surf.top + 0.5);
                ctx.lineTo(ix + 1.8, surf.top + 0.5);
                ctx.lineTo(ix, surf.top + 0.5 + Math.min(6.5, h * 1.15));
                ctx.closePath();
                ctx.fill();
              }
            }
            ctx.restore();
          }
        }
      }

      // ----- B. Render & Scatter Settled Side/Corner Items (Leaves, Petals, Kash, Droplets) -----
      for (let i = settledItems.length - 1; i >= 0; i--) {
        const item = settledItems[i];
        const surf = surfaces[item.surfaceIdx];
        if (!surf || !surf.el.isConnected) {
          settledItems.splice(i, 1);
          continue;
        }
        const ix = surf.left + item.offsetX;
        const iy = surf.top + item.sideOffset;
        if (iy < -24 || iy > height + 24) continue;

        // If cursor approaches settled item, launch it cleanly back into the wind!
        if (mouse.active) {
          const dx = mouse.x - ix;
          const dy = mouse.y - iy;
          if (dx * dx + dy * dy < 72 * 72) {
            bursts.push({
              kind: item.kind === 'leaf' ? 'leaf' : item.kind === 'petal' ? 'petal' : 'spark-burst',
              x: ix,
              y: iy,
              vx: rand(-35, 35) + mouse.vx * 0.22,
              vy: rand(-48, -16),
              size: item.size,
              alpha: item.alpha,
              phase: rand(0, Math.PI * 2),
              freq: 1.8,
              rot: item.rot,
              vRot: rand(-2.2, 2.2),
              color: item.color,
              secondary: item.secondary,
              life: rand(0.9, 1.5),
            });
            settledItems.splice(i, 1);
            continue;
          }
        }

        ctx.save();
        ctx.translate(ix, iy);
        ctx.rotate(item.rot);
        if (item.kind === 'leaf') {
          drawLeaf(ctx, item.size, item.color, item.secondary, item.alpha, 0.9);
        } else if (item.kind === 'petal') {
          drawPetal(ctx, item.size, item.color, item.alpha, 0.9);
        } else if (item.kind === 'kash') {
          ctx.globalAlpha = item.alpha;
          ctx.strokeStyle = item.color;
          ctx.fillStyle = item.color;
          ctx.beginPath();
          ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-3, -4, -5, -7);
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(3, -4, 5, -7);
          ctx.stroke();
        } else if (item.kind === 'droplet') {
          ctx.globalAlpha = item.alpha;
          ctx.fillStyle = item.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, 2.2, 1.2, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // ----- C. Update & Render Falling / Floating Main Particles -----
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];

        if (p.kind === 'ripple') {
          p.phase += dt * p.freq;
          if (p.phase >= 1) {
            p.phase = 0;
            p.x = rand(40, width - 40);
            p.y = height - rand(8, 108);
          }
          const radius = 2 + p.phase * 26;
          const alpha = (1 - p.phase) * 0.34;
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, radius, radius * 0.28, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        const swayX = Math.sin(tSec * p.freq + p.phase) * 14;
        // Subtle mouse cursor breeze deflection
        let breezePushX = 0;
        let breezePushY = 0;
        if (mouse.active && p.kind !== 'rain') {
          const dx = p.x - mouse.x;
          const dy = p.y - mouse.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < 95 * 95 && distSq > 4) {
            const dist = Math.sqrt(distSq);
            const push = (1 - dist / 95) * 65;
            breezePushX = (dx / dist) * push;
            breezePushY = (dy / dist) * push * 0.45;
          }
        }

        p.x += (p.vx + swayX + breezePushX) * dt;
        p.y += (p.vy + breezePushY) * dt;
        p.rot += p.vRot * dt;

        // Card Outer-Rim Collision & Subtle Accumulation
        if (surfaces.length > 0 && p.vy > 0) {
          for (let sIdx = 0; sIdx < surfaces.length; sIdx++) {
            const surf = surfaces[sIdx];
            if (!surf.el.isConnected || surf.bottom < 0 || surf.top > height) continue;
            if (p.x >= surf.left + 12 && p.x <= surf.right - 12 && Math.abs(p.y - surf.top) < 6) {
              // Skip accumulation if user's cursor is hovering right there
              const nearCursor =
                mouse.active &&
                Math.hypot(mouse.x - p.x, mouse.y - surf.top) < 72;

              if (!nearCursor) {
                if (seasonId === 'sheet' && (p.kind === 'snow-dust' || p.kind === 'snow-crystal')) {
                  const bIdx = Math.min(
                    surf.buckets.length - 1,
                    Math.max(0, Math.floor((p.x - (surf.left + 8)) / BUCKET_STEP))
                  );
                  const edgeBias = Math.abs(bIdx / Math.max(1, surf.buckets.length - 1) - 0.5) * 2;
                  // Restrict snow build-up to the left & right side corners (outer 25% each side) so center stays completely unobstructed
                  if (edgeBias > 0.52) {
                    const maxCap = 6.8 * ((edgeBias - 0.52) / 0.48);
                    if (surf.buckets[bIdx] < maxCap) {
                      surf.buckets[bIdx] = Math.min(maxCap, surf.buckets[bIdx] + (p.kind === 'snow-crystal' ? 0.9 : 0.45));
                      if (bIdx > 0) surf.buckets[bIdx - 1] = Math.min(maxCap, surf.buckets[bIdx - 1] + 0.18);
                      if (bIdx < surf.buckets.length - 1) surf.buckets[bIdx + 1] = Math.min(maxCap, surf.buckets[bIdx + 1] + 0.18);
                    }
                    p.y = -18;
                    p.x = rand(0, width);
                    break;
                  }
                } else if (
                  (seasonId === 'hemanta' && p.kind === 'leaf') ||
                  (seasonId === 'basanta' && p.kind === 'petal') ||
                  (seasonId === 'sharat' && p.kind === 'kash-wisp')
                ) {
                  // Only settle near outer corners/sides (outside main text area!)
                  const distFromCorner = Math.min(p.x - surf.left, surf.right - p.x);
                  if (distFromCorner < 52 && settledItems.length < 20 && Math.random() < 0.28) {
                    const snapSide = Math.random() < 0.35 && surf.bottom - surf.top > 110;
                    const nearRight = p.x - surf.left > surf.width * 0.5;
                    settledItems.push({
                      kind: p.kind === 'leaf' ? 'leaf' : p.kind === 'petal' ? 'petal' : 'kash',
                      surfaceIdx: sIdx,
                      offsetX: snapSide ? (nearRight ? surf.width + 2 : -2) : p.x - surf.left,
                      sideOffset: snapSide ? rand(24, Math.min(125, surf.bottom - surf.top - 24)) : -1.5,
                      size: Math.min(p.size, 9.2),
                      rot: rand(-0.9, 0.9),
                      color: p.color,
                      secondary: p.secondary,
                      alpha: p.alpha + 0.1,
                    });
                    p.y = -20;
                    p.x = rand(0, width);
                    break;
                  }
                } else if (seasonId === 'barsha' && p.kind === 'rain' && Math.random() < 0.16) {
                  // Subtle rim droplet splash arc on top border + occasional clinging droplet
                  if (bursts.length < 36) {
                    bursts.push({
                      kind: 'spark-burst',
                      x: p.x,
                      y: surf.top - 1,
                      vx: rand(-35, 35),
                      vy: rand(-38, -14),
                      size: 1.15,
                      alpha: isDark ? 0.55 : 0.42,
                      phase: 0,
                      freq: 0,
                      rot: 0,
                      vRot: 0,
                      color: p.color,
                      life: 0.26,
                    });
                  }
                  if (settledItems.length < 14 && Math.random() < 0.22) {
                    settledItems.push({
                      kind: 'droplet',
                      surfaceIdx: sIdx,
                      offsetX: p.x - surf.left,
                      sideOffset: -0.5,
                      size: 2,
                      rot: 0,
                      color: p.color,
                      alpha: isDark ? 0.45 : 0.35,
                    });
                  }
                  p.y = -24;
                  p.x = rand(0, width);
                  break;
                }
              }
            }
          }
        }

        if (p.vy > 0 && p.y > height + 24) {
          p.y = -24;
          p.x = rand(0, width);
        } else if (p.vy < 0 && p.y < -24) {
          p.y = height + 24;
          p.x = rand(0, width);
        }
        if (p.x > width + 32) p.x = -32;
        else if (p.x < -32) p.x = width + 32;

        const isInsideTextCore =
          surfaces.length > 0 &&
          surfaces.some(
            (s) =>
              s.el.isConnected &&
              s.bottom > 0 &&
              s.top < height &&
              p.x > s.left + 12 &&
              p.x < s.right - 12 &&
              p.y > s.top + 12 &&
              p.y < s.bottom - 12
          );
        const depthAlpha = isInsideTextCore ? p.alpha * 0.48 : p.alpha;

        ctx.save();
        if (p.kind === 'snow-dust' || p.kind === 'pollen' || p.kind === 'sun-mote') {
          const shimmer = p.kind === 'snow-dust' ? 1 : 0.55 + 0.45 * Math.sin(tSec * p.freq + p.phase);
          ctx.globalAlpha = depthAlpha * shimmer;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === 'snow-crystal') {
          ctx.globalAlpha = depthAlpha;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.05;
          ctx.lineCap = 'round';
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          drawCrystalSnowflake(ctx, p.size);
        } else if (p.kind === 'rain') {
          ctx.globalAlpha = depthAlpha;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 1.0;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + p.size * 0.14, p.y + p.size);
          ctx.stroke();
        } else if (p.kind === 'petal') {
          const flutter = 0.55 + 0.45 * Math.cos(tSec * p.freq + p.phase);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          drawPetal(ctx, p.size, p.color, depthAlpha, flutter);
        } else if (p.kind === 'kash-wisp') {
          ctx.globalAlpha = depthAlpha;
          ctx.strokeStyle = p.color;
          ctx.fillStyle = p.color;
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.beginPath();
          ctx.arc(0, 0, 1.35, 0, Math.PI * 2);
          ctx.fill();
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(-4, -p.size * 0.55, -p.size * 0.65, -p.size);
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(0, -p.size * 0.65, 1, -p.size * 1.1);
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(4, -p.size * 0.55, p.size * 0.7, -p.size * 0.9);
          ctx.stroke();
        } else if (p.kind === 'leaf') {
          const roll = 0.6 + 0.4 * Math.sin(tSec * p.freq + p.phase);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          drawLeaf(ctx, p.size, p.color, p.secondary, depthAlpha, roll);
        } else if (p.kind === 'firefly') {
          const pulse = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(tSec * p.freq + p.phase));
          ctx.globalAlpha = depthAlpha * pulse;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // ----- D. Render Short-Lived Scatter Bursts (Triggered by Hover Clear & Splashes) -----
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i];
        b.life = (b.life ?? 0.5) - dt;
        if (b.life <= 0) {
          bursts.splice(i, 1);
          continue;
        }
        b.vy += 85 * dt; // soft gravity
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.vRot * dt;

        ctx.save();
        const fade = Math.min(1, b.life * 2.2);
        if (b.kind === 'leaf') {
          ctx.translate(b.x, b.y);
          ctx.rotate(b.rot);
          drawLeaf(ctx, b.size, b.color, b.secondary, b.alpha * fade, 0.85);
        } else if (b.kind === 'petal') {
          ctx.translate(b.x, b.y);
          ctx.rotate(b.rot);
          drawPetal(ctx, b.size, b.color, b.alpha * fade, 0.85);
        } else {
          ctx.globalAlpha = b.alpha * fade;
          ctx.fillStyle = b.color;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    rafId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(rafId);
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('scroll', handleScroll, { capture: true });
      observer.disconnect();
    };
  }, [seasonId, actualTheme, mouseRef]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none z-[15] print:hidden select-none"
      aria-hidden="true"
    />
  );
};
