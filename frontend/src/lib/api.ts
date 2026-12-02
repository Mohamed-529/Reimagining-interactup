import type {
  CircleId,
  HealthResponse,
  PassportVerifyResponse,
  PublicPassportMintResponse,
  SpeakerBadgeMintRequest,
  SpeakerBoothStreamEvent,
  SpeakerBoothStreamRequest,
  StudentPublicStateResponse,
} from '../types/passport';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '';

async function requestJson<TResponse>(
  path: string,
  init: RequestInit,
): Promise<TResponse> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: 'include', // Uses HttpOnly Secure cookies — zero localStorage token leaks
    headers,
  });

  if (!response.ok) {
    throw new Error(`API request failed (${String(response.status)}) on ${path}`);
  }

  return (await response.json()) as TResponse;
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>('/api/v1/health', { method: 'GET' });
}

export function fetchStudentState(studentId: string): Promise<StudentPublicStateResponse> {
  return requestJson<StudentPublicStateResponse>(`/api/v1/students/${studentId}/state`, {
    method: 'GET',
  });
}

export function updateStudentCircle(
  studentId: string,
  circleId: CircleId,
  action: 'join' | 'leave',
): Promise<StudentPublicStateResponse> {
  return requestJson<StudentPublicStateResponse>(`/api/v1/students/${studentId}/circles`, {
    method: 'POST',
    body: JSON.stringify({ circle_id: circleId, action }),
  });
}

export function recordStreakOutcome(
  studentId: string,
  outcome: 'win' | 'loss',
): Promise<StudentPublicStateResponse> {
  return requestJson<StudentPublicStateResponse>(`/api/v1/students/${studentId}/streak`, {
    method: 'POST',
    body: JSON.stringify({ outcome }),
  });
}

export function mintStudentPassport(studentId: string): Promise<PublicPassportMintResponse> {
  return requestJson<PublicPassportMintResponse>(`/api/v1/students/${studentId}/passport/mint`, {
    method: 'POST',
  });
}

export function verifyGrowthPassport(
  presentationToken: string,
): Promise<PassportVerifyResponse> {
  return requestJson<PassportVerifyResponse>('/api/v1/passport/verify', {
    method: 'POST',
    body: JSON.stringify({ presentation_token: presentationToken }),
  });
}

export function mintSpeakerBoothBadge(
  payload: SpeakerBadgeMintRequest,
): Promise<PublicPassportMintResponse> {
  return requestJson<PublicPassportMintResponse>('/api/v1/speaker-booth/mint-badge', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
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
  const fetchInit: RequestInit = {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify(payload),
    ...(signal !== undefined ? { signal } : {}),
  };

  const response = await fetch(`${API_BASE_URL}/api/v1/speaker-booth/analyze-stream`, fetchInit);
  if (!response.ok) {
    throw new Error(`SSE stream failed (${String(response.status)})`);
  }

  if (response.body === null) {
    throw new Error('ReadableStream body unavailable on SSE response.');
  }

  const reader = response.body.getReader();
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
      if (rawBlock.length > 0) {
        const parsed = parseSseBlock(rawBlock);
        if (parsed !== null) {
          lastEvent = parsed;
          onEvent(parsed);
        }
      }
      separatorIndex = buffer.indexOf('\n\n');
    }
  }

  const trailing = buffer.trim();
  if (trailing.length > 0) {
    const parsed = parseSseBlock(trailing);
    if (parsed !== null) {
      lastEvent = parsed;
      onEvent(parsed);
    }
  }

  if (lastEvent === null) {
    throw new Error('SSE diagnostic stream completed without emitting events.');
  }
  return lastEvent;
}
