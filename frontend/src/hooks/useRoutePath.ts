import { useCallback, useEffect, useState } from 'react';

export type AppRoute = 'landing' | 'studio';

function resolveRoute(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  return normalized === '/studio' ? 'studio' : 'landing';
}

export interface RouteController {
  readonly route: AppRoute;
  readonly navigateTo: (target: AppRoute, hash?: string) => void;
}

/**
 * Lightweight History-API router separating the cinematic landing showcase (`/`)
 * from the full interactive Practice & Verification workspace (`/studio`).
 */
export function useRoutePath(): RouteController {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window === 'undefined' ? 'landing' : resolveRoute(window.location.pathname),
  );

  useEffect(() => {
    const handlePopState = (): void => {
      setRoute(resolveRoute(window.location.pathname));
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  const navigateTo = useCallback((target: AppRoute, hash?: string): void => {
    const basePath = target === 'studio' ? '/studio' : '/';
    const cleanHash =
      hash !== undefined && hash.length > 0 ? (hash.startsWith('#') ? hash : `#${hash}`) : '';
    const nextUrl = `${basePath}${cleanHash}`;

    if (typeof window !== 'undefined') {
      const currentFull = `${window.location.pathname}${window.location.hash}`;
      if (currentFull !== nextUrl) {
        window.history.pushState(null, '', nextUrl);
      }
    }

    setRoute(target);

    if (typeof window === 'undefined') {
      return;
    }

    if (cleanHash.length > 1) {
      const targetId = cleanHash.slice(1);
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          const element = document.getElementById(targetId);
          if (element !== null) {
            element.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  return { route, navigateTo };
}
