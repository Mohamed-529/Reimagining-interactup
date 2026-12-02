import { type ReactNode, useState } from 'react';
import { motion } from 'framer-motion';
import { mintStudentPassport, verifyGrowthPassport } from '../lib/api';
import type { VerifiedPassportSnapshot } from '../types/passport';

interface PassportInspectorProps {
  readonly reducedMotion: boolean;
  readonly externalPassport: VerifiedPassportSnapshot | null;
  readonly onPassportUpdated: (snapshot: VerifiedPassportSnapshot) => void;
}

const DEFAULT_PUBLIC_PREVIEW = {
  student_id: 'stu_ananya_2026',
  fluency_tier: 'Keynote',
  streak_count: 42,
  appreciation_points: 1280,
  circle_badges: ['Fluency Debates', 'Startup Launchpad'],
} as const;

type LocalStatus = 'idle' | 'loading' | 'offline';

export function PassportInspector({
  reducedMotion,
  externalPassport,
  onPassportUpdated,
}: PassportInspectorProps): ReactNode {
  const [localStatus, setLocalStatus] = useState<LocalStatus>('idle');
  const [offlineMessage, setOfflineMessage] = useState<string>('');

  const handleMintAndVerify = async (): Promise<void> => {
    setLocalStatus('loading');
    try {
      const issued = await mintStudentPassport(DEFAULT_PUBLIC_PREVIEW.student_id);
      const verified = await verifyGrowthPassport(issued.public_presentation_token);
      onPassportUpdated({ issued, verified, source: 'inspector' });
      setLocalStatus('idle');
    } catch {
      setLocalStatus('offline');
      setOfflineMessage(
        'FastAPI backend is offline locally. Start uvicorn on :8000 to mint live ES256 SD-JWT credentials, or run backend pytest.',
      );
    }
  };

  const cardMotionProps = reducedMotion
    ? {}
    : {
        whileHover: { y: -3 },
        transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1] as const },
      };

  const isVerified = externalPassport !== null;

  const disclosedFluency = isVerified
    ? String(
        externalPassport.verified.disclosed_claims['fluency_tier'] ??
          DEFAULT_PUBLIC_PREVIEW.fluency_tier,
      )
    : DEFAULT_PUBLIC_PREVIEW.fluency_tier;

  const disclosedStreak = isVerified
    ? String(
        externalPassport.verified.disclosed_claims['streak_count'] ??
          DEFAULT_PUBLIC_PREVIEW.streak_count,
      )
    : String(DEFAULT_PUBLIC_PREVIEW.streak_count);

  const disclosedPoints = isVerified
    ? String(
        externalPassport.verified.disclosed_claims['appreciation_points'] ??
          DEFAULT_PUBLIC_PREVIEW.appreciation_points,
      )
    : String(DEFAULT_PUBLIC_PREVIEW.appreciation_points);

  const rawBadges = isVerified
    ? externalPassport.verified.disclosed_claims['circle_badges']
    : DEFAULT_PUBLIC_PREVIEW.circle_badges;
  const disclosedBadges = Array.isArray(rawBadges)
    ? rawBadges
    : [...DEFAULT_PUBLIC_PREVIEW.circle_badges];

  return (
    <section className="panel" aria-labelledby="passport-section-heading">
      <div className="section-header">
        <div>
          <h2 id="passport-section-heading" className="section-title">
            SD-JWT Growth Passport Selective Disclosure
          </h2>
          <p className="section-subtitle">
            Candidates share a cryptographic ES256 presentation URL revealing speaking fluency,
            streak continuity, and Speaker Booth badges while keeping demerit logs and PII hashed
            behind salted SHA-256 digests.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={localStatus === 'loading'}
          onClick={() => {
            void handleMintAndVerify();
          }}
        >
          {localStatus === 'loading' ? 'Minting ES256 SD-JWT...' : 'Mint & Verify Live SD-JWT'}
        </button>
      </div>

      <div className="passport-grid">
        <motion.article className="claim-card" {...cardMotionProps}>
          <div className="claim-card-header">
            <h3 className="claim-card-title">Recruiter-Visible Claims</h3>
            <span className="badge badge-verified" data-testid="passport-verified-badge">
              {isVerified
                ? externalPassport.source === 'speaker-booth'
                  ? 'ES256 · SPEAKER BOOTH MINTED'
                  : 'ES256 VERIFIED'
                : 'DISCLOSED SET'}
            </span>
          </div>
          <ul className="claim-list">
            <li className="claim-row">
              <span className="claim-key">fluency_tier</span>
              <span className="claim-val-public" data-testid="passport-fluency-claim">
                {disclosedFluency}
              </span>
            </li>
            <li className="claim-row">
              <span className="claim-key">streak_count</span>
              <span className="claim-val-public" data-testid="passport-streak-claim">
                {disclosedStreak} days
              </span>
            </li>
            <li className="claim-row">
              <span className="claim-key">appreciation_points</span>
              <span className="claim-val-public">{disclosedPoints} pts</span>
            </li>
            <li className="claim-row">
              <span className="claim-key">circle_badges</span>
              <span className="claim-val-public" data-testid="passport-badges-claim">
                {disclosedBadges.join(', ')}
              </span>
            </li>
          </ul>
        </motion.article>

        <motion.article className="claim-card" {...cardMotionProps}>
          <div className="claim-card-header">
            <h3 className="claim-card-title">Cryptographically Redacted Claims</h3>
            <span className="badge badge-redacted">WITHHELD (_sd DIGEST ONLY)</span>
          </div>
          <ul className="claim-list">
            <li className="claim-row">
              <span className="claim-key">private_demerit_points</span>
              <span className="claim-val-hidden">[UNDECODABLE SHA-256]</span>
            </li>
            <li className="claim-row">
              <span className="claim-key">private_demerit_notes</span>
              <span className="claim-val-hidden">[UNDECODABLE SHA-256]</span>
            </li>
            <li className="claim-row">
              <span className="claim-key">private_email</span>
              <span className="claim-val-hidden">[UNDECODABLE SHA-256]</span>
            </li>
          </ul>
        </motion.article>
      </div>

      {isVerified && (
        <div className="token-box" data-testid="verified-sd-jwt-output">
          <strong>Verified Issuer:</strong> {externalPassport.verified.issuer} &nbsp;|&nbsp;
          <strong>Algorithm:</strong> {externalPassport.verified.algorithm} &nbsp;|&nbsp;
          <strong>Opaque Hidden Digests (incl. decoys):</strong>{' '}
          {String(externalPassport.verified.hidden_digest_count)}
          <br />
          <strong>Public Presentation Token:</strong>{' '}
          {externalPassport.issued.public_presentation_token}
        </div>
      )}

      {localStatus === 'offline' && (
        <p className="status-banner" role="status">
          {offlineMessage}
        </p>
      )}
    </section>
  );
}
