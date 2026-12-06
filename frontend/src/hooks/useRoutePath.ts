import { useCallback, useEffect, useState } from 'react';

export type AppRoute = 'landing' | 'studio';

function resolveRoute(pathname: string): AppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  // Both `/studio` and shareable recruiter links `/verify?passport=<sd-jwt>` mount the workspace/verifier
  return normalized === '/studio' || normalized === '/verify' ? 'studio' : 'landing';
}

export interface RouteController {
  readonly route: AppRoute;
  readonly navigateTo: (target: AppRoute, hash?: string) => void;
}

/**
 * Lightweight History-API router separating the cinematic landing showcase (`/`)
 * from the full interactive Practice & Verification workspace (`/studio`, `/verify`).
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

  // When a recruiter lands directly on `/verify?passport=...`, scroll smoothly to the verifier section
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const normalized = window.location.pathname.replace(/\/+$/, '') || '/';
    if (normalized === '/verify') {
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          document
            .getElementById('recruiter-portal-section')
            ?.scrollIntoView({ behavior: 'auto', block: 'start' });
        });
      });
    }
  }, []);

  const navigateTo = useCallback((target: AppRoute, hash?: string): void => {
    const basePath = target === 'studio' ? '/studio' : '/';
    const cleanHash =
      hash !== undefined && hash.length > 0 ? (hash.startsWith('#') ? hash : `#${hash}`) : '';
    const preservedSearch =
      target === 'studio' && typeof window !== 'undefined' && window.location.search.includes('passport=')
        ? window.location.search
        : '';
    const nextUrl = `${basePath}${preservedSearch}${cleanHash}`;

    if (typeof window !== 'undefined') {
      const currentFull = `${window.location.pathname}${window.location.search}${window.location.hash}`;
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
