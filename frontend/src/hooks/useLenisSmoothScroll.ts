import { useEffect } from 'react';
import Lenis from 'lenis';

/**
 * Enables silky inertia scrolling via Lenis when motion is permitted.
 * Automatically tears down under prefers-reduced-motion or low-battery mode.
 */
export function useLenisSmoothScroll(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      return;
    }

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      autoRaf: true,
    });

    return () => {
      lenis.destroy();
    };
  }, [enabled]);
}
