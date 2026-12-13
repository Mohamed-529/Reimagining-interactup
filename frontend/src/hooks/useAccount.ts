import { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthModalMode } from '../components/auth/AuthModal';
import {
  ApiRequestError,
  fetchSessionBootstrap,
  hasActiveCsrfCookie,
  loginUser,
  logoutUser,
  registerStudent,
} from '../lib/api';
import type {
  AuthSessionResponse,
  AuthUserResponse,
  AuthLoginRequest,
  AuthRegisterRequest,
} from '../types/passport';
function useSession() {
  const [user, setUser] = useState<AuthUserResponse | null>(null);
  const [checking, setChecking] = useState(hasActiveCsrfCookie);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reset = useCallback(() => {
    setError(null);
  }, []);
  const lock = useRef(false);
  useEffect(() => {
    if (!checking) return;
    let active = true;
    void fetchSessionBootstrap()
      .then((s) => {
        if (active) setUser(s.authenticated ? s.user : null);
      })
      .catch(() => {
        if (active) setError('Unable to check your session. Reload to retry.');
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [checking]);
  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted && (user || hasActiveCsrfCookie())) location.reload();
    };
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pageshow', restore);
    };
  }, [user]);
  return { user, setUser, checking, busy, setBusy, reset, error, setError, lock };
}
function useAuthActions() {
  const { user, setUser, checking, busy, setBusy, reset, error, setError, lock } = useSession();
  async function change(action: () => Promise<AuthSessionResponse | null>) {
    if (lock.current || checking) return false;
    lock.current = true;
    setBusy(true);
    reset();
    try {
      const result = await action();
      setUser(result?.user ?? null);
      return true;
    } catch (e) {
      setError(e instanceof ApiRequestError ? e.detail : 'Account service unavailable. Please retry.');
      return false;
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return { change, user, checking, busy, reset, error, setError };
}
export function useAccount() {
  const { change, user, checking, busy, reset, error, setError } = useAuthActions();
  const [mode, setMode] = useState<AuthModalMode | null>(null);
  const close = useCallback(() => {
    setMode(null);
    reset();
  }, [reset]);
  return {
    member: {
      user,
      checking,
      signIn: (mode: AuthModalMode, message?: string) => {
        setError(message ?? null);
        setMode(mode);
      },
    },
    logout: () => {
      void change(async () => {
        await logoutUser();
        return null;
      });
    },
    modal: {
      isOpen: mode !== null,
      initialMode: mode ?? 'login',
      authBusy: busy,
      authError: error,
      onClose: close,
      onClearError: reset,
      onRegister: (payload: AuthRegisterRequest) => change(() => registerStudent(payload)),
      onLogin: (payload: AuthLoginRequest) => change(() => loginUser(payload)),
    },
  };
}
