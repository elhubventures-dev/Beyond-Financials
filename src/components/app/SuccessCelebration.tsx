/**
 * Beyond Financials - Celebratory Success Checkmark & Confetti Effect
 *
 * Provides a spring-animated SVG checkmark emblem with expanding halo ripple
 * and a lightweight Canvas 2D celebratory confetti burst using the institutional
 * Beyond Financials palette (emerald, gold, royal blue).
 *
 * - Strictly compositor-only CSS transforms/opacity + self-cleaning Canvas RAF loop
 * - Honors `prefers-reduced-motion: reduce` automatically
 * - SSR-safe and hidden in print media (`.no-print`)
 */

import React, { useEffect, useRef, useState } from 'react';

export interface AnimatedSuccessCheckmarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CONFIG = {
  sm: {
    container: 'w-12 h-12',
    ring: 'w-12 h-12',
    svg: 'w-7 h-7',
  },
  md: {
    container: 'w-16 h-16',
    ring: 'w-16 h-16',
    svg: 'w-9 h-9',
  },
  lg: {
    container: 'w-20 h-20',
    ring: 'w-20 h-20',
    svg: 'w-11 h-11',
  },
} as const;

export const AnimatedSuccessCheckmark: React.FC<AnimatedSuccessCheckmarkProps> = ({
  size = 'lg',
  className = '',
}) => {
  const dims = SIZE_CONFIG[size];

  return (
    <div
      className={`relative inline-flex items-center justify-center mx-auto select-none ${dims.container} ${className}`}
      aria-hidden="true"
    >
      {/* Expanding celebratory ripple halo */}
      <span
        className={`bf-check-ripple pointer-events-none absolute inset-0 rounded-full border-2 border-emerald-400/70 dark:border-emerald-400/60 ${dims.ring}`}
      />
      <span
        className={`bf-check-ripple-delayed pointer-events-none absolute inset-0 rounded-full border border-[#FBBF24]/70 ${dims.ring}`}
      />

      {/* Radial accent sparkle ticks */}
      <svg
        viewBox="0 0 96 96"
        className="bf-check-burst pointer-events-none absolute -inset-3 w-[calc(100%+1.5rem)] h-[calc(100%+1.5rem)] overflow-visible"
      >
        <g strokeLinecap="round" strokeWidth="2.5">
          <line x1="48" y1="4" x2="48" y2="11" stroke="#10B981" />
          <line x1="48" y1="85" x2="48" y2="92" stroke="#10B981" />
          <line x1="4" y1="48" x2="11" y2="48" stroke="#FBBF24" />
          <line x1="85" y1="48" x2="92" y2="48" stroke="#FBBF24" />
          <line x1="17" y1="17" x2="22" y2="22" stroke="#0046AD" />
          <line x1="74" y1="74" x2="79" y2="79" stroke="#0046AD" />
          <line x1="79" y1="17" x2="74" y2="22" stroke="#FBBF24" />
          <line x1="22" y1="74" x2="17" y2="79" stroke="#10B981" />
        </g>
      </svg>

      {/* Spring-popped circular emerald emblem */}
      <div
        className={`bf-check-spring relative ${dims.container} rounded-full bg-gradient-to-br from-emerald-500 to-emerald-600 dark:from-emerald-500 dark:to-emerald-700 text-white shadow-lg shadow-emerald-600/25 dark:shadow-emerald-950/60 ring-4 ring-emerald-100 dark:ring-emerald-950/80 flex items-center justify-center`}
      >
        <svg viewBox="0 0 52 52" className={dims.svg} fill="none">
          <circle
            cx="26"
            cy="26"
            r="22"
            stroke="currentColor"
            strokeOpacity="0.28"
            strokeWidth="2.5"
            className="bf-check-circle-stroke"
          />
          <path
            d="M15.5 26.8L22.8 34L36.8 19.5"
            stroke="currentColor"
            strokeWidth="4.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="bf-check-path-stroke"
          />
        </svg>
      </div>
    </div>
  );
};

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  color: string;
  rotation: number;
  rotationSpeed: number;
  tiltAngle: number;
  tiltSpeed: number;
  shape: 'ribbon' | 'circle' | 'diamond';
  opacity: number;
  delayMs: number;
}

const CONFETTI_COLORS = [
  '#10B981', // Emerald 500
  '#34D399', // Emerald 400
  '#FBBF24', // Beyond Gold
  '#F59E0B', // Warm Amber Gold
  '#0046AD', // Beyond Royal Blue
  '#3B82F6', // Luminous Blue
  '#93C5FD', // Soft Sky Accent
];

export interface ConfettiBurstProps {
  /** Triggers the celebratory burst when true */
  active?: boolean;
  /** Duration in milliseconds before the canvas fades out and cleans up */
  durationMs?: number;
  /** Number of confetti pieces to launch */
  particleCount?: number;
}

export const ConfettiBurst: React.FC<ConfettiBurstProps> = ({
  active = true,
  durationMs = 2800,
  particleCount = 76,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(active);

  useEffect(() => {
    if (!active || typeof window === 'undefined') {
      setVisible(false);
      return;
    }

    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      setVisible(false);
      return;
    }

    setVisible(true);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    // Originate burst near the upper-center receipt confirmation hero
    const originX = width * 0.5;
    const originY = Math.min(height * 0.3, 280);
    const spreadScale = Math.min(Math.max(width / 900, 0.68), 1.15);

    const shapes: Array<ConfettiParticle['shape']> = ['ribbon', 'ribbon', 'ribbon', 'diamond', 'circle'];
    const particles: ConfettiParticle[] = Array.from({ length: particleCount }, (_, i) => {
      // Fan upward in a graceful celebratory dome (-155° to -25°)
      const angleDeg = -155 + (130 * (i / Math.max(particleCount - 1, 1))) + (Math.random() - 0.5) * 18;
      const angleRad = (angleDeg * Math.PI) / 180;
      const speed = (6.8 + Math.random() * 8.4) * spreadScale;
      const shape = shapes[i % shapes.length];

      return {
        x: originX + (Math.random() - 0.5) * 32,
        y: originY + (Math.random() - 0.5) * 16,
        vx: Math.cos(angleRad) * speed,
        vy: Math.sin(angleRad) * speed - 1.6,
        width: shape === 'circle' ? 5 + Math.random() * 3.5 : 6.5 + Math.random() * 5,
        height: shape === 'ribbon' ? 11 + Math.random() * 7 : 6.5 + Math.random() * 4,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.16,
        tiltAngle: Math.random() * Math.PI * 2,
        tiltSpeed: 0.08 + Math.random() * 0.1,
        shape,
        opacity: 1,
        delayMs: Math.random() * 140,
      };
    });

    let rafId = 0;
    const startTime = performance.now();
    let lastTime = startTime;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const dt = Math.min((now - lastTime) / 16.667, 2.2);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      const fadeStart = durationMs * 0.58;
      let anyAlive = false;

      for (const p of particles) {
        if (elapsed < p.delayMs) {
          anyAlive = true;
          continue;
        }

        // Physics update: air drag + gentle gravity + paper flutter
        p.vx *= Math.pow(0.984, dt);
        p.vy = p.vy * Math.pow(0.988, dt) + 0.27 * dt;
        p.x += (p.vx + Math.sin(p.tiltAngle) * 0.45) * dt;
        p.y += p.vy * dt;
        p.rotation += p.rotationSpeed * dt;
        p.tiltAngle += p.tiltSpeed * dt;

        if (elapsed > fadeStart) {
          const fadeProgress = (elapsed - fadeStart) / Math.max(durationMs - fadeStart, 1);
          p.opacity = Math.max(0, 1 - fadeProgress);
        }

        if (p.opacity <= 0.01 || p.y > height + 40) {
          continue;
        }

        anyAlive = true;
        ctx.save();
        ctx.globalAlpha = p.opacity;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        const flutterScaleY = p.shape === 'ribbon' ? Math.max(0.22, Math.abs(Math.cos(p.tiltAngle))) : 1;
        ctx.scale(1, flutterScaleY);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.width * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'diamond') {
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-p.width * 0.45, -p.width * 0.45, p.width * 0.9, p.width * 0.9);
        } else {
          ctx.fillRect(-p.width * 0.5, -p.height * 0.5, p.width, p.height);
        }

        ctx.restore();
      }

      if (anyAlive && elapsed < durationMs) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, width, height);
        setVisible(false);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [active, durationMs, particleCount]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="bf-success-confetti"
      className="no-print fixed inset-0 pointer-events-none z-50"
    />
  );
};
