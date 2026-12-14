import { useState } from 'react';
import { useWrite } from '../../network/data';
import { Submit } from '../../network/UI';
import type { AchievementRecordResponse } from '../../types/passport';

const fields = {
  fluency_tier: 'Speaking fluency',
  streak_count: 'Streak',
  appreciation_points: 'Appreciation',
  circle_badges: 'Circle badges',
};
type Claim = keyof typeof fields;
interface Presentation {
  passport_id: string;
  public_presentation_token: string;
  disclosed_claims: string[];
}
export function Share({ id }: Readonly<{ id: string }>) {
  const [claims, set] = useState<Claim[]>(['fluency_tier']);
  const [show, reveal] = useState(false);
  const { busy, error, result, send } = useWrite<Presentation>();
  const ready =
    show &&
    result?.passport_id === id &&
    result.public_presentation_token &&
    result.disclosed_claims.length === claims.length &&
    claims.every((x) => result.disclosed_claims.includes(x));
  return (
    <form
      className="scope"
      onSubmit={(e) => {
        e.preventDefault();
        reveal(true);
        void send('/passport/present', { passport_id: id, disclose_claims: claims });
      }}
    >
      <fieldset disabled={busy}>
        <legend>Share selected evidence</legend>
        <p>
          Anyone with the link can see your alias and selected claims. Earlier links work until expiry or
          revocation.
        </p>
        {(Object.keys(fields) as Claim[]).map((key) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={claims.includes(key)}
              onChange={(e) => {
                reveal(false);
                set(e.target.checked ? [...claims, key] : claims.filter((x) => x !== key));
              }}
            />
            {fields[key]}
          </label>
        ))}
      </fieldset>
      {claims.length ? (
        <Submit label="Create limited link" busy={busy} error={show ? error : ''} />
      ) : (
        <p role="status">Select at least one claim.</p>
      )}
      {ready && (
        <a className="link" href={'/verify?passport=' + encodeURIComponent(result.public_presentation_token)}>
          Review limited presentation ↗
        </a>
      )}
      {show && result && !ready && <p role="alert">Could not confirm these claims. Try again.</p>}
    </form>
  );
}
export function Evidence({ rows }: Readonly<{ rows: readonly AchievementRecordResponse[] }>) {
  return (
    <details className="scope">
      <summary>Speaking evidence · {rows.length}</summary>
      {rows.length ? (
        <ol>
          {[...rows]
            .sort((a, b) => b.earned_at.localeCompare(a.earned_at))
            .map((r) => (
              <li key={r.achievement_id}>
                <strong>{r.title}</strong>
                <br />
                {r.earned_at.slice(0, 10)} · Supporting sessions · {r.evidence_session_ids.length}
              </li>
            ))}
        </ol>
      ) : (
        <p>Verified achievements will appear here after eligible practice.</p>
      )}
      <a className="link" href="/workspace">
        See programme credentials separately →
      </a>
    </details>
  );
}
