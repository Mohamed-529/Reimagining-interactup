import type {
  AuthLoginRequest,
  AuthLogoutResponse,
  AuthRegisterRequest,
  AuthSessionBootstrapResponse,
  AuthSessionResponse,
  AuthUserResponse,
  CircleId,
  HealthResponse,
  PassportRevokeResponse,
  PassportVerifyResponse,
  PublicPassportMintResponse,
  SpeakerBadgeMintRequest,
  SpeakerBoothStreamEvent,
  SpeakerBoothStreamRequest,
  SpeakerSessionDetailResponse,
  SpeakerSessionListResponse,
  StudentAchievementsResponse,
  StudentActivitiesResponse,
  StudentPublicStateResponse,
} from '../types/passport';

const REQUEST_TIMEOUT_MS = 15000;
const AUDIO_TIMEOUT_MS = 90000;
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';
const CSRF_COOKIE_NAME = 'interactup_csrf';
const SESSION_HINT_KEY = 'interactup_session_hint';

let inMemoryCsrfToken: string | null = null;

function setSessionHint(active: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (active) {
      window.sessionStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.sessionStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage unavailability in private browsing
  }
}

function hasSessionHint(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.sessionStorage.getItem(SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined' || document.cookie.length === 0) {
    return null;
  }
  const targetPrefix = `${name}=`;
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(targetPrefix)) {
      return decodeURIComponent(trimmed.slice(targetPrefix.length));
    }
  }
  return null;
}

export function hasActiveCsrfCookie(): boolean {
  return (
    inMemoryCsrfToken !== null ||
    readCookieValue(CSRF_COOKIE_NAME) !== null ||
    hasSessionHint() ||
    API_BASE_URL.length > 0
  );
}

function resolveCsrfToken(): string | null {
  return readCookieValue(CSRF_COOKIE_NAME) ?? inMemoryCsrfToken;
}

export function clearCsrfTokenCache(): void {
  inMemoryCsrfToken = null;
  setSessionHint(false);
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = 'ApiRequestError';
    this.status = status;
    this.detail = detail;
  }
}

async function parseErrorDetail(response: Response, path: string): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown; hint?: unknown; error?: unknown };
    if (typeof body.detail === 'string' && body.detail.trim().length > 0) {
      return typeof body.hint === 'string' ? body.detail + ' ' + body.hint : body.detail;
    }
    if (Array.isArray(body.detail) && body.detail.length > 0) {
      const first = body.detail[0] as { msg?: unknown };
      if (typeof first.msg === 'string') {
        return first.msg;
      }
    }
    if (typeof body.error === 'string' && body.error.trim().length > 0) {
      return body.error;
    }
  } catch {
    // Fall back to generic status detail
  }
  return `API request failed (${String(response.status)}) on ${path}`;
}

export async function requestJson<TResponse>(
  path: string,
  init: RequestInit,
  options?: { readonly includeCsrf?: boolean },
): Promise<TResponse> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (options?.includeCsrf === true) {
    const csrf = resolveCsrfToken();
    if (csrf !== null) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    credentials: 'include', // Uses HttpOnly Secure cookies — zero localStorage token leaks
    headers,
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response, path);
    throw new ApiRequestError(response.status, detail);
  }

  return (await response.json()) as TResponse;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/v1/health', { method: 'GET' });
}

export async function registerStudent(payload: AuthRegisterRequest): Promise<AuthSessionResponse> {
  const session = await requestJson<AuthSessionResponse>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  inMemoryCsrfToken = session.csrf_token;
  setSessionHint(true);
  return session;
}

export async function loginUser(payload: AuthLoginRequest): Promise<AuthSessionResponse> {
  const session = await requestJson<AuthSessionResponse>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  inMemoryCsrfToken = session.csrf_token;
  setSessionHint(true);
  return session;
}

export async function fetchSessionBootstrap(): Promise<AuthSessionBootstrapResponse> {
  const bootstrap = await requestJson<AuthSessionBootstrapResponse>('/api/v1/auth/session', {
    method: 'GET',
  });
  if (bootstrap.authenticated) {
    if (bootstrap.csrf_token !== null) {
      inMemoryCsrfToken = bootstrap.csrf_token;
    }
    setSessionHint(true);
  } else {
    clearCsrfTokenCache();
  }
  return bootstrap;
}

export function fetchCurrentUser(): Promise<AuthUserResponse> {
  return requestJson<AuthUserResponse>('/api/v1/auth/me', { method: 'GET' });
}

export async function logoutUser(): Promise<AuthLogoutResponse> {
  try {
    return await requestJson<AuthLogoutResponse>(
      '/api/v1/auth/logout',
      { method: 'POST' },
      { includeCsrf: true },
    );
  } finally {
    clearCsrfTokenCache();
  }
}

export function fetchMyStudentState(): Promise<StudentPublicStateResponse> {
  return requestJson<StudentPublicStateResponse>('/api/v1/students/me/state', {
    method: 'GET',
  });
}

export function fetchMySpeakingSessions(limit = 10): Promise<SpeakerSessionListResponse> {
  return requestJson<SpeakerSessionListResponse>(`/api/v1/speaker-booth/sessions?limit=${String(limit)}`, {
    method: 'GET',
  });
}

export function fetchMyAchievements(): Promise<StudentAchievementsResponse> {
  return requestJson<StudentAchievementsResponse>('/api/v1/students/me/achievements', {
    method: 'GET',
  });
}

export function fetchMyActivities(limit = 15): Promise<StudentActivitiesResponse> {
  return requestJson<StudentActivitiesResponse>(`/api/v1/students/me/activities?limit=${String(limit)}`, {
    method: 'GET',
  });
}

export async function uploadAudioSpeakerSession(params: {
  readonly audio: Blob;
  readonly filename: string;
  readonly topic: string;
  readonly durationSeconds: number;
  readonly fallbackTranscript?: string;
}): Promise<SpeakerSessionDetailResponse> {
  const formData = new FormData();
  formData.append('audio', params.audio, params.filename);
  formData.append('topic', params.topic);
  formData.append('duration_seconds', String(Math.max(1.0, Number(params.durationSeconds.toFixed(1)))));
  if (params.fallbackTranscript !== undefined && params.fallbackTranscript.trim().length > 0) {
    formData.append('fallback_transcript', params.fallbackTranscript.trim());
  }

  const headers = new Headers();
  const csrf = resolveCsrfToken();
  if (csrf !== null) {
    headers.set('X-CSRF-Token', csrf);
  }

  const response = await fetch(`${API_BASE_URL}/api/v1/speaker-booth/sessions/audio`, {
    method: 'POST',
    credentials: 'include',
    headers,
    body: formData,
    signal: AbortSignal.timeout(AUDIO_TIMEOUT_MS),
  });

  if (!response.ok) {
    const detail = await parseErrorDetail(response, '/api/v1/speaker-booth/sessions/audio');
    throw new ApiRequestError(response.status, detail);
  }

  return (await response.json()) as SpeakerSessionDetailResponse;
}

export function updateMyCircle(
  circleId: CircleId,
  action: 'join' | 'leave',
): Promise<StudentPublicStateResponse> {
  return requestJson<StudentPublicStateResponse>(
    '/api/v1/students/me/circles',
    {
      method: 'POST',
      body: JSON.stringify({ circle_id: circleId, action }),
    },
    { includeCsrf: true },
  );
}

export function pauseMyStreak(): Promise<StudentPublicStateResponse> {
  return requestJson<StudentPublicStateResponse>(
    '/api/v1/students/me/streak/pause',
    { method: 'POST' },
    { includeCsrf: true },
  );
}

export function mintMyPassport(): Promise<PublicPassportMintResponse> {
  return requestJson<PublicPassportMintResponse>(
    '/api/v1/students/me/passport/mint',
    { method: 'POST' },
    { includeCsrf: true },
  );
}

export function revokeGrowthPassport(passportId: string): Promise<PassportRevokeResponse> {
  return requestJson<PassportRevokeResponse>(
    `/api/v1/passport/${passportId}/revoke`,
    { method: 'POST' },
    { includeCsrf: true },
  );
}

export function verifyGrowthPassport(presentationToken: string): Promise<PassportVerifyResponse> {
  return requestJson<PassportVerifyResponse>('/api/v1/passport/verify', {
    method: 'POST',
    body: JSON.stringify({ presentation_token: presentationToken }),
  });
}

export function mintSpeakerBoothBadge(payload: SpeakerBadgeMintRequest): Promise<PublicPassportMintResponse> {
  return requestJson<PublicPassportMintResponse>(
    '/api/v1/speaker-booth/mint-badge',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    { includeCsrf: true },
  );
}

function parseSseBlock(block: string): SpeakerBoothStreamEvent | null {
  const dataLines: string[] = [];
  for (const rawLine of block.split(/\r?\n/)) {
    if (rawLine.startsWith('data:')) {
      dataLines.push(rawLine.slice(5).trim());
    }
  }
  if (dataLines.length === 0) {
    return null;
  }
  return JSON.parse(dataLines.join('\n')) as SpeakerBoothStreamEvent;
}

export async function streamSpeakerDiagnostics(
  payload: SpeakerBoothStreamRequest,
  onEvent: (event: SpeakerBoothStreamEvent) => void,
  signal?: AbortSignal,
): Promise<SpeakerBoothStreamEvent> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  const csrf = resolveCsrfToken();
  if (csrf !== null) {
    headers['X-CSRF-Token'] = csrf;
  }

  const fetchInit: RequestInit = {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(AUDIO_TIMEOUT_MS)])
      : AbortSignal.timeout(AUDIO_TIMEOUT_MS),
  };

  const response = await fetch(`${API_BASE_URL}/api/v1/speaker-booth/analyze-stream`, fetchInit);
  if (!response.ok) {
    const detail = await parseErrorDetail(response, '/api/v1/speaker-booth/analyze-stream');
    throw new ApiRequestError(response.status, detail);
  }

  if (response.body === null) {
    throw new Error('ReadableStream body unavailable on SSE response.');
  }

  return readDiagnostics(response.body, onEvent);
}
async function readDiagnostics(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: SpeakerBoothStreamEvent) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let lastEvent: SpeakerBoothStreamEvent | null = null;

  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) {
      break;
    }
    buffer += decoder.decode(chunk.value, { stream: true });

    let separatorIndex = buffer.indexOf('\n\n');
    while (separatorIndex !== -1) {
      const rawBlock = buffer.slice(0, separatorIndex).trim();
      buffer = buffer.slice(separatorIndex + 2);
      const parsed = parseSseBlock(rawBlock);
      if (parsed !== null) {
        lastEvent = parsed;
        onEvent(parsed);
      }
      separatorIndex = buffer.indexOf('\n\n');
    }
  }

  const trailing = (buffer + decoder.decode()).trim();
  if (trailing.length > 0) {
    const parsed = parseSseBlock(trailing);
    if (parsed !== null) {
      lastEvent = parsed;
      onEvent(parsed);
    }
  }

  if (lastEvent === null || lastEvent.event_type !== 'final_summary') {
    throw new Error('SSE diagnostic stream ended before final_summary was received.');
  }
  return lastEvent;
}
