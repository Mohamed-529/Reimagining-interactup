import { useCallback, useState, useRef, useEffect } from 'react';
import { ApiRequestError, requestJson } from '../lib/api';
import type { Goal, Programme, Receipt } from './types';
export const reasons: Record<Goal, string> = {
  Communication: 'Practise speaking with a group and get comfortable presenting your ideas.',
  Leadership: 'Learn how experienced leaders make decisions.',
  Industry: 'Work on business problems or study a new field with peers.',
  Entrepreneurship: 'Get feedback on an early idea and meet other builders.',
  Competitions: 'Prepare for contests and interviews with other students.',
  Community: 'Meet people who share your interests, on campus and beyond.',
};
const BASE = '/api/v1';
const BACKOFF = 300;
function message(e: unknown) {
  if (e instanceof ApiRequestError) {
    if (e.status === 429) return 'Too many requests. Wait a minute before retrying.';
    if (e.status === 401) return 'Your session has expired. Sign in again to continue.';
    return e.detail;
  }
  return 'The server did not confirm the request. Check your connection and retry.';
}

async function read<T>(path: string, signal: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestJson<T>(BASE + path, { method: 'GET', signal });
    } catch (e) {
      if (signal.aborted || attempt >= 2 || (e instanceof ApiRequestError && e.status < 500)) throw e;
      await new Promise<void>((resolve) => window.setTimeout(resolve, BACKOFF * 2 ** attempt));
      signal.throwIfAborted();
    }
  }
}
export function useData<T>(
  path: string,
  loader: (path: string, signal: AbortSignal) => Promise<T> = read<T>,
): { data?: T; error?: string; status?: number; retry: () => void } {
  const [version, setVersion] = useState(0);
  const [result, setResult] = useState<{ path: string; data?: T; error?: string; status?: number }>({
    path: '',
  });
  useEffect(() => {
    const controller = new AbortController();
    setResult({ path });
    void loader(path, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, data });
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted)
          setResult({ path, error: message(e), status: e instanceof ApiRequestError ? e.status : 0 });
      });
    return () => {
      controller.abort();
    };
  }, [path, version, loader]);
  return {
    ...(result.path === path ? result : {}),
    retry: () => {
      setVersion((v) => v + 1);
    },
  };
}
export function useWrite<T extends object>() {
  const [status, setStatus] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<T | null>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
    },
    [],
  );
  const send = useCallback(async (path: string, body: object, method = 'POST') => {
    if (controller.current && !controller.current.signal.aborted) return;
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setStatus(0);
    setError('');
    setResult(null);
    try {
      const response = await requestJson<T | null>(
        BASE + path,
        { method, body: JSON.stringify(body), signal: request.signal },
        { includeCsrf: path !== '/enquiries' },
      );
      if (request.signal.aborted) return;
      if (!response || typeof response !== 'object') throw new Error('Missing response');
      setResult(response);
      return response;
    } catch (e) {
      if (!request.signal.aborted) {
        const code = e instanceof ApiRequestError ? e.status : 0;
        setStatus(code);
        setError(writeError(path, e));
      }
    } finally {
      if (controller.current === request) controller.current = null;
      if (!request.signal.aborted) setBusy(false);
    }
  }, []);
  return { busy, error, result, send, status };
}
export function confirmed(receipt: Receipt | null, kind: 'E' | 'A') {
  return (
    receipt?.status === 'submitted' && new RegExp('^IU-' + kind + '-[A-F0-9]{16}$').test(receipt.reference)
  );
}
export function useCatalogue() {
  return useData<Programme[]>('/opportunities');
}
function writeError(path: string, e: unknown) {
  return path === '/passport/verify' && e instanceof ApiRequestError && e.status === 401
    ? e.detail
    : message(e);
}
