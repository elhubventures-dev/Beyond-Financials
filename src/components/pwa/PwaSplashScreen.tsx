import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAuth } from '../../providers/AuthProvider';
import { useTheme } from '../../providers/ThemeProvider';

export const PWA_SPLASH_IMAGE_SRC =
  '/assets/aistudio/Beyond_Financials_Splash_Screen_69c0099c.png';

const MIN_SPLASH_MS = 1800;
const REDUCED_MOTION_SPLASH_MS = 450;
const MAX_SPLASH_WAIT_MS = 3200;
const FADE_DURATION_MS = 450;

export function isPwaStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const matchesDisplayMode =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      window.matchMedia('(display-mode: minimal-ui)').matches);
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return matchesDisplayMode || nav.standalone === true;
}

export function shouldShowPwaSplash(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;

  const disableSplash = /(?:^\?|&)splash=0(?:&|$)/.test(window.location.search);
  if (disableSplash) return false;

  return true;
}

function cleanupStaticSplash(resolvedTheme: 'light' | 'dark') {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.remove('bf-pwa-splash-active');
  const staticSplash = document.getElementById('bf-pwa-splash');
  if (staticSplash) {
    staticSplash.setAttribute('hidden', '');
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolvedTheme === 'dark' ? '#060D1B' : '#0A2540');
  }
}

/**
 * Full-screen PWA launch splash screen displaying the Beyond Financials brand artwork.
 * Coordinates seamlessly with the pre-React `#bf-pwa-splash` node so both installed PWAs
 * and initial browser/mobile app launches show the splash screen with zero blank flash,
 * hold briefly until the artwork is painted and session hydration settles, then fade out smoothly.
 */
export const PwaSplashScreen: React.FC = () => {
  const { isLoading: isAuthLoading } = useAuth();
  const { resolvedTheme } = useTheme();
  const [visible, setVisible] = useState<boolean>(() => shouldShowPwaSplash());
  const [exiting, setExiting] = useState<boolean>(false);
  const [imageReady, setImageReady] = useState<boolean>(false);
  const [minElapsed, setMinElapsed] = useState<boolean>(false);
  const [maxElapsed, setMaxElapsed] = useState<boolean>(false);
  const mountedAtRef = useRef<number>(Date.now());
  const imgRef = useRef<HTMLImageElement | null>(null);
  const resolvedThemeRef = useRef(resolvedTheme);
  resolvedThemeRef.current = resolvedTheme;

  // Hand off seamlessly from the pre-React static splash element to the React overlay
  useLayoutEffect(() => {
    if (typeof document === 'undefined') return;
    if (!visible) {
      cleanupStaticSplash(resolvedThemeRef.current);
      return;
    }

    document.documentElement.classList.add('bf-pwa-splash-active');
    const staticSplash = document.getElementById('bf-pwa-splash');
    if (staticSplash) {
      staticSplash.setAttribute('hidden', '');
    }

    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setImageReady(true);
    }
  }, [visible]);

  // Keep status bar / theme-color matched to splash navy while visible, then restore on exit
  useEffect(() => {
    if (!visible || typeof document === 'undefined') return;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (!metaTheme) return;
    metaTheme.setAttribute(
      'content',
      exiting ? (resolvedTheme === 'dark' ? '#060D1B' : '#0A2540') : '#020E30'
    );
  }, [visible, exiting, resolvedTheme]);

  // Enforce minimum brand reveal time and a hard ceiling so slow networks never stall launch
  useEffect(() => {
    if (!visible) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const minDelay = prefersReducedMotion ? REDUCED_MOTION_SPLASH_MS : MIN_SPLASH_MS;
    const elapsed = Date.now() - mountedAtRef.current;

    const minTimer = window.setTimeout(
      () => setMinElapsed(true),
      Math.max(0, minDelay - elapsed)
    );
    const maxTimer = window.setTimeout(
      () => setMaxElapsed(true),
      Math.max(0, MAX_SPLASH_WAIT_MS - elapsed)
    );

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, [visible]);

  // Trigger fade-out once minimum reveal time + image paint + auth hydration settle (or ceiling reached)
  useEffect(() => {
    if (!visible || exiting) return;
    if ((!isAuthLoading && minElapsed && imageReady) || maxElapsed) {
      setExiting(true);
    }
  }, [visible, exiting, isAuthLoading, minElapsed, imageReady, maxElapsed]);

  // Unmount after fade-out completes and restore theme-color + scroll
  useEffect(() => {
    if (!exiting) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const fadeMs = prefersReducedMotion ? 150 : FADE_DURATION_MS;
    const finishTimer = window.setTimeout(() => {
      cleanupStaticSplash(resolvedThemeRef.current);
      setVisible(false);
    }, fadeMs);

    return () => window.clearTimeout(finishTimer);
  }, [exiting]);

  if (!visible) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Beyond Financials"
      data-testid="pwa-splash-screen"
      className={`fixed inset-0 z-[99999] flex items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_50%_42%,#07225F_0%,#020E30_72%,#010920_100%)] transition-all duration-[450ms] ease-out motion-reduce:duration-150 ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      <img
        ref={imgRef}
        src={PWA_SPLASH_IMAGE_SRC}
        alt="Beyond Financials — Your All-in-One Digital Financial Platform"
        decoding="sync"
        fetchPriority="high"
        draggable={false}
        onLoad={() => setImageReady(true)}
        onError={() => {
          cleanupStaticSplash(resolvedThemeRef.current);
          setVisible(false);
        }}
        className="w-full h-full object-cover sm:object-contain object-center select-none pointer-events-none"
      />
    </div>
  );
};
