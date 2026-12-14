import { useCallback, useState, useEffect } from 'react';
import { useWrite } from './data';
import { Intro, Submit } from './UI';
import type { PassportVerifyResponse } from '../types/passport';
function useVerification() {
  const [token, setToken] = useState(() => new URLSearchParams(location.search).get('passport') ?? '');
  const [submitted, setSubmitted] = useState('');
  const { busy, error, result, send, status } = useWrite<PassportVerifyResponse>();
  const verify = useCallback(() => {
    setSubmitted(token);
    void send('/passport/verify', { presentation_token: token.trim() });
  }, [send, token]);
  const [auto, setAuto] = useState(Boolean(token));
  useEffect(() => {
    if (auto) {
      setAuto(false);
      verify();
    }
  }, [auto, verify]);
  return {
    token,
    setToken,
    verify,
    busy,
    error: token === submitted ? error : '',
    status,
    valid: result?.verified && token === submitted ? result : null,
  };
}
export default function Verify() {
  const { token, setToken, verify, busy, error, valid, status } = useVerification();
  return (
    <div className="wrap page split trust">
      <div>
        <Intro label="Growth Passport" title="Verify a credential">
          Paste a shared presentation to check the issuer’s signature, expiry and revocation status.
        </Intro>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            verify();
          }}
        >
          <label>
            Shared presentation
            <textarea
              required
              minLength={20}
              spellCheck={false}
              disabled={busy}
              data-testid="recruiter-token-input"
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
              }}
            />
          </label>
          <Submit label="Verify credential" busy={busy} error={error} />
        </form>
      </div>
      <Result status={status} busy={busy} error={error} valid={valid} />
    </div>
  );
}

function verdict(error: string, status: number) {
  if (!error) return 'Not verified';
  if (status === 401 && error.includes('revoked')) return 'Credential revoked';
  if (status === 401 || status === 422 || status === 400) return 'Invalid presentation';
  return 'Verification unavailable';
}
function Result({
  status,
  busy,
  error,
  valid,
}: Readonly<Pick<ReturnType<typeof useVerification>, 'status' | 'busy' | 'error' | 'valid'>>) {
  const failure = verdict(error, status);
  const result = valid ? 'Verified Authentic' : failure;
  return (
    <aside className="sheet" aria-live="polite" aria-busy={busy}>
      <span className="seal" data-valid={!!valid} aria-hidden="true">
        {valid ? '✓' : 'IU'}
      </span>
      <h2 data-testid="recruiter-status-pill">{busy ? 'Checking…' : result}</h2>
      {valid && (
        <div data-testid="verified-sd-jwt-output">
          <h3>{valid.display_alias}</h3>
          <details open className="enter">
            <summary>Issuer and shared evidence</summary>
            <p>{valid.issuer}</p>
            <dl className="facts">
              {Object.entries(valid.disclosed_claims).map(([key, value]) => (
                <div key={key}>
                  <dt>{key.replaceAll('_', ' ')}</dt>
                  <dd>{Array.isArray(value) ? value.join(', ') || 'None' : value}</dd>
                </div>
              ))}
            </dl>
          </details>
        </div>
      )}
      <p data-testid="redacted-demerits-shield">Private coaching notes · Hidden · Never Shared</p>
    </aside>
  );
}
