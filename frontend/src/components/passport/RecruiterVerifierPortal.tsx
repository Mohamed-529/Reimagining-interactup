import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { INTERACTUP_CIRCLES } from '../../data/circles';
import { mintStudentPassport, verifyGrowthPassport } from '../../lib/api';
import type {
  CircleId,
  FluencyTier,
  PassportVerifyResponse,
  VerifiedPassportSnapshot,
} from '../../types/passport';
import { BorderBeam } from '../ui/BorderBeam';
import { DecryptedText } from '../ui/DecryptedText';
import { SpotlightCard } from '../ui/SpotlightCard';

interface RecruiterVerifierPortalProps {
  readonly studentId: string;
  readonly reducedMotion: boolean;
  readonly joinedCircles: readonly CircleId[];
  readonly externalPassport: VerifiedPassportSnapshot | null;
  readonly streakCount: number;
  readonly streakPaused: boolean;
  readonly appreciationPoints: number;
  readonly passportDirty: boolean;
  readonly onWinMatch: () => void;
  readonly onPauseOnLoss: () => void;
  readonly onBeforeMint: () => Promise<void>;
  readonly onPassportUpdated: (snapshot: VerifiedPassportSnapshot) => void;
}

const LADDER_RUNGS: readonly { readonly days: number; readonly label: string }[] = [
  { days: 14, label: '14d Warmup' },
  { days: 30, label: '30d Fluent' },
  { days: 42, label: '42d Keynote' },
  { days: 60, label: '60d Sovereign' },
];

export function RecruiterVerifierPortal({
  studentId,
  reducedMotion,
  joinedCircles,
  externalPassport,
  streakCount,
  streakPaused,
  appreciationPoints,
  passportDirty,
  onWinMatch,
  onPauseOnLoss,
  onBeforeMint,
  onPassportUpdated,
}: RecruiterVerifierPortalProps): ReactNode {
  const [tokenInput, setTokenInput] = useState<string>('');
  const [busyAction, setBusyAction] = useState<'none' | 'minting' | 'verifying'>('none');
  const [recruiterResult, setRecruiterResult] = useState<PassportVerifyResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [streakNote, setStreakNote] = useState<string>(
    'Win matches to climb rungs, or trigger Pause-on-Loss to verify zero-reset streak protection.',
  );

  const cardRef = useRef<HTMLDivElement>(null);
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const springRotateY = useSpring(useTransform(pointerX, [-0.5, 0.5], [-8, 8]), {
    stiffness: 220,
    damping: 24,
  });
  const springRotateX = useSpring(useTransform(pointerY, [-0.5, 0.5], [8, -8]), {
    stiffness: 220,
    damping: 24,
  });

  // Sync recruiter display when a new passport arrives from Speaker Booth
  useEffect(() => {
    if (externalPassport !== null) {
      setTokenInput(externalPassport.issued.public_presentation_token);
      setRecruiterResult(externalPassport.verified);
      setVerifyError(null);
    }
  }, [externalPassport]);

  // Support direct recruiter verification URL (?passport=<sd-jwt>)
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const sharedToken = params.get('passport');
    if (sharedToken !== null && sharedToken.trim().length >= 20) {
      setTokenInput(sharedToken);
      void verifyGrowthPassport(sharedToken)
        .then((verified) => {
          setRecruiterResult(verified);
          setVerifyError(null);
        })
        .catch(() => {
          setVerifyError(
            'Shared Growth Passport URL token failed ES256 verification or expired.',
          );
        });
    }
  }, []);

  const handleCardPointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (reducedMotion || cardRef.current === null) {
      return;
    }
    const rect = cardRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) {
      return;
    }
    const normX = (event.clientX - rect.left) / rect.width - 0.5;
    const normY = (event.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(normX);
    pointerY.set(normY);
  };

  const handleCardPointerLeave = (): void => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const activeFluencyTier: FluencyTier =
    externalPassport !== null &&
    typeof externalPassport.verified.disclosed_claims['fluency_tier'] === 'string'
      ? (externalPassport.verified.disclosed_claims['fluency_tier'] as FluencyTier)
      : streakCount >= 40
        ? 'Keynote'
        : streakCount >= 25
          ? 'Persuasive'
          : 'Articulate';

  const circleBadgeLabels =
    joinedCircles.length > 0
      ? joinedCircles.map((id) => INTERACTUP_CIRCLES[id].badgeLabel)
      : ['Fluency Debates'];

  const mintCurrentCandidatePassport = async (): Promise<VerifiedPassportSnapshot> => {
    await onBeforeMint();
    const issued = await mintStudentPassport(studentId);
    const verified = await verifyGrowthPassport(issued.public_presentation_token);
    const snapshot: VerifiedPassportSnapshot = { issued, verified, source: 'inspector' };
    onPassportUpdated(snapshot);
    return snapshot;
  };

  const handleMintButtonClick = async (): Promise<void> => {
    setBusyAction('minting');
    setVerifyError(null);
    try {
      await mintCurrentCandidatePassport();
    } catch {
      setVerifyError(
        'FastAPI backend is offline locally. Start uvicorn on :8000 to mint ES256 SD-JWT credentials.',
      );
    } finally {
      setBusyAction('none');
    }
  };

  const handleLoadAndVerifyCandidateToken = async (): Promise<void> => {
    setBusyAction('verifying');
    setVerifyError(null);
    try {
      let tokenToVerify = externalPassport?.issued.public_presentation_token ?? '';
      if (tokenToVerify.length < 20 || passportDirty) {
        const freshlyMinted = await mintCurrentCandidatePassport();
        tokenToVerify = freshlyMinted.issued.public_presentation_token;
      }
      setTokenInput(tokenToVerify);
      const verified = await verifyGrowthPassport(tokenToVerify);
      setRecruiterResult(verified);
    } catch {
      setVerifyError(
        'Could not mint or verify candidate SD-JWT token. Ensure FastAPI is running on :8000.',
      );
    } finally {
      setBusyAction('none');
    }
  };

  const handleVerifyPastedToken = async (): Promise<void> => {
    const trimmed = tokenInput.trim();
    if (trimmed.length < 20) {
      setVerifyError('Paste a valid compact SD-JWT presentation token (minimum 20 characters).');
      return;
    }
    setBusyAction('verifying');
    setVerifyError(null);
    try {
      const verified = await verifyGrowthPassport(trimmed);
      setRecruiterResult(verified);
    } catch {
      setRecruiterResult(null);
      setVerifyError(
        'Cryptographic verification failed (401): signature tampered, untrusted issuer, or private claim violation.',
      );
    } finally {
      setBusyAction('none');
    }
  };

  const verifiedClaims = recruiterResult?.disclosed_claims ?? externalPassport?.verified.disclosed_claims;
  const displayFluency =
    verifiedClaims !== undefined && typeof verifiedClaims['fluency_tier'] === 'string'
      ? verifiedClaims['fluency_tier']
      : activeFluencyTier;
  const displayStreak =
    verifiedClaims !== undefined && typeof verifiedClaims['streak_count'] === 'number'
      ? String(verifiedClaims['streak_count'])
      : String(streakCount);
  const displayPoints =
    verifiedClaims !== undefined && typeof verifiedClaims['appreciation_points'] === 'number'
      ? String(verifiedClaims['appreciation_points'])
      : String(appreciationPoints);
  const rawBadges = verifiedClaims?.['circle_badges'];
  const displayBadges = Array.isArray(rawBadges) ? rawBadges : circleBadgeLabels;

  const isVerified = recruiterResult !== null || externalPassport !== null;
  const activeVerified = recruiterResult ?? externalPassport?.verified ?? null;

  return (
    <section
      id="recruiter-portal-section"
      className="panel portal-section"
      aria-labelledby="passport-section-heading"
    >
      <div className="section-header">
        <div>
          <span className="eyebrow">
            3D GROWTH PASSPORT &amp; RECRUITER VERIFICATION PORTAL
          </span>
          <h2 id="passport-section-heading" className="section-title">
            Sovereign SD-JWT Growth Passport &amp; Recruiter Verifier
          </h2>
          <p className="section-subtitle">
            Simulate InteractUp&apos;s Pause-on-Loss Streak Ladder on the 3D-tilt passport card,
            then test recruiter-side ES256 verification proving zero leakage of private demerit logs
            or PII.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          data-testid="mint-live-passport-button"
          disabled={busyAction !== 'none'}
          onClick={() => {
            void handleMintButtonClick();
          }}
        >
          {busyAction === 'minting' ? 'Minting ES256 SD-JWT...' : 'Mint Live SD-JWT Passport'}
        </button>
      </div>

      <div className="portal-grid">
        {/* Left Column: 3D Pointer-Tilt Growth Passport Card + Pause-on-Loss Simulator */}
        <div className="passport-left-stack">
          <div
            ref={cardRef}
            className="tilt-stage-perspective"
            onPointerMove={handleCardPointerMove}
            onPointerLeave={handleCardPointerLeave}
          >
            <motion.article
              className="passport-3d-card"
              data-testid="growth-passport-3d-card"
              {...(reducedMotion
                ? {}
                : { style: { rotateX: springRotateX, rotateY: springRotateY } })}
            >
              <BorderBeam active={!reducedMotion} />
              <div className="passport-3d-header">
                <div>
                  <span className="metric-label">INTERACTUP CAREER VAULT // HOLDER</span>
                  <h3 className="passport-holder-name">Ananya K.</h3>
                </div>
                <span className="badge badge-verified" data-testid="passport-verified-badge">
                  {isVerified
                    ? externalPassport?.source === 'speaker-booth'
                      ? 'ES256 · SPEAKER BOOTH MINTED'
                      : 'ES256 VERIFIED'
                    : 'READY TO MINT'}
                </span>
              </div>

              <div className="passport-3d-stats">
                <div className="passport-stat-cell">
                  <span className="metric-label">FLUENCY TIER</span>
                  <span className="passport-stat-val">{activeFluencyTier}</span>
                </div>
                <div className="passport-stat-cell">
                  <span className="metric-label">STREAK LADDER</span>
                  <span className="passport-stat-val" data-testid="streak-count-value">
                    {String(streakCount)} days
                  </span>
                </div>
                <div className="passport-stat-cell">
                  <span className="metric-label">APPRECIATION</span>
                  <span className="passport-stat-val">{String(appreciationPoints)} pts</span>
                </div>
              </div>

              <div className="passport-3d-footer">
                <span>
                  3D TILT: {reducedMotion ? 'LOCKED (REDUCED MOTION)' : 'GPU PARALLAX ±8°'}
                </span>
                <span>SIGNING: ECDSA P-256 (ES256)</span>
              </div>
            </motion.article>
          </div>

          {/* Stationary Pause-on-Loss Streak Simulator Deck */}
          <div className="streak-sim-box" aria-label="Pause-on-Loss Streak Simulator">
            <div className="streak-sim-top">
              <span className="metric-label">PAUSE-ON-LOSS STREAK SIMULATOR</span>
              <span
                className={streakPaused ? 'badge badge-cyan' : 'badge badge-verified'}
                data-testid="streak-status-badge"
              >
                {streakPaused ? 'PAUSED · RUNG PROTECTED' : 'ACTIVE MOMENTUM'}
              </span>
            </div>

            <div className="streak-rungs" aria-label="Streak ladder milestones">
              {LADDER_RUNGS.map((rung) => {
                const unlocked = streakCount >= rung.days;
                return (
                  <div
                    key={rung.days}
                    className={`streak-rung${unlocked ? ' streak-rung-unlocked' : ''}`}
                  >
                    <span>{rung.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="streak-sim-actions">
              <button
                type="button"
                className="btn btn-primary"
                data-testid="win-match-button"
                onClick={() => {
                  onWinMatch();
                  setStreakNote(
                    `Match won! Climbed to ${String(streakCount + 1)} days (+35 appreciation points).`,
                  );
                }}
              >
                Win Match (+1 Streak)
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                data-testid="pause-on-loss-button"
                onClick={() => {
                  onPauseOnLoss();
                  setStreakNote(
                    `Pause-on-Loss triggered: your ${String(streakCount)}-day rung stays protected with zero reset penalty.`,
                  );
                }}
              >
                Pause on Loss (Hold Rung)
              </button>
            </div>
            <p className="streak-sim-note" data-testid="streak-sim-note">
              {streakNote}
            </p>
          </div>
        </div>

        {/* Right Column: Company / Recruiter SD-JWT Verification Portal */}
        <div className="recruiter-verifier-col">
          <div className="recruiter-header">
            <h3 className="claim-card-title">Company / Recruiter Verification Portal</h3>
            <span className="badge badge-cyan">POST /api/v1/passport/verify</span>
          </div>

          <div className="booth-transcript-field">
            <label htmlFor="recruiter-token-input" className="metric-label">
              CANDIDATE SD-JWT PRESENTATION TOKEN
            </label>
            <textarea
              id="recruiter-token-input"
              data-testid="recruiter-token-input"
              className="booth-textarea recruiter-token-textarea"
              rows={3}
              value={tokenInput}
              placeholder="Paste a candidate's SD-JWT presentation token (eyJ...~disclosure~), or click Load Candidate's Minted Token..."
              onChange={(event) => {
                setTokenInput(event.target.value);
              }}
            />
          </div>

          <div className="booth-controls">
            <button
              type="button"
              className="btn btn-primary"
              data-testid="load-minted-token-button"
              disabled={busyAction !== 'none'}
              onClick={() => {
                void handleLoadAndVerifyCandidateToken();
              }}
            >
              {busyAction === 'verifying'
                ? 'Verifying ES256 Signature...'
                : "Load Candidate's Minted Token"}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              data-testid="verify-token-button"
              disabled={busyAction !== 'none' || tokenInput.trim().length === 0}
              onClick={() => {
                void handleVerifyPastedToken();
              }}
            >
              Verify Pasted Token
            </button>
          </div>

          {verifyError !== null && (
            <p className="verify-error-banner" role="alert" data-testid="recruiter-verify-error">
              {verifyError}
            </p>
          )}

          {/* Verified Public Claims + Cryptographic Redaction Shields (Spotlight + DecryptedText) */}
          <div className="recruiter-claims-stack">
            <SpotlightCard
              className="claim-card"
              spotlightColor="rgba(52, 211, 153, 0.14)"
              disabled={reducedMotion}
            >
              <div className="claim-card-header">
                <h4 className="claim-sub-title">Recruiter-Visible Claims</h4>
                <span className="badge badge-verified" data-testid="recruiter-status-pill">
                  {activeVerified !== null ? `${activeVerified.algorithm} VERIFIED` : 'PREVIEW'}
                </span>
              </div>
              <ul className="claim-list">
                <li className="claim-row">
                  <span className="claim-key">fluency_tier</span>
                  <DecryptedText
                    text={displayFluency}
                    triggerKey={`${displayFluency}-${String(activeVerified !== null)}`}
                    reducedMotion={reducedMotion}
                    className="claim-val-public"
                    testId="passport-fluency-claim"
                  />
                </li>
                <li className="claim-row">
                  <span className="claim-key">streak_count</span>
                  <DecryptedText
                    text={`${displayStreak} days`}
                    triggerKey={`${displayStreak}-${String(activeVerified !== null)}`}
                    reducedMotion={reducedMotion}
                    className="claim-val-public"
                    testId="passport-streak-claim"
                  />
                </li>
                <li className="claim-row">
                  <span className="claim-key">appreciation_points</span>
                  <span className="claim-val-public">{displayPoints} pts</span>
                </li>
                <li className="claim-row">
                  <span className="claim-key">circle_badges</span>
                  <span className="claim-val-public" data-testid="passport-badges-claim">
                    {displayBadges.join(', ')}
                  </span>
                </li>
              </ul>
            </SpotlightCard>

            <SpotlightCard
              className="claim-card"
              spotlightColor="rgba(251, 113, 133, 0.14)"
              disabled={reducedMotion}
            >
              <div className="claim-card-header">
                <h4 className="claim-sub-title">Cryptographically Hidden (_sd digest)</h4>
                <span className="badge badge-redacted">ZERO LEAKAGE</span>
              </div>
              <ul className="claim-list">
                <li className="claim-row" data-testid="redacted-demerits-shield">
                  <span className="claim-key">private_demerit_points</span>
                  <span className="claim-val-hidden">
                    [REDACTED BY SD-JWT SELECTIVE DISCLOSURE]
                  </span>
                </li>
                <li className="claim-row">
                  <span className="claim-key">private_demerit_notes</span>
                  <span className="claim-val-hidden">
                    [REDACTED BY SD-JWT SELECTIVE DISCLOSURE]
                  </span>
                </li>
                <li className="claim-row" data-testid="redacted-email-shield">
                  <span className="claim-key">private_email</span>
                  <span className="claim-val-hidden">
                    [REDACTED BY SD-JWT SELECTIVE DISCLOSURE]
                  </span>
                </li>
              </ul>
            </SpotlightCard>
          </div>

          {activeVerified !== null && (
            <div className="token-box" data-testid="verified-sd-jwt-output">
              <strong>Verified Issuer:</strong> {activeVerified.issuer} &nbsp;|&nbsp;
              <strong>Algorithm:</strong> {activeVerified.algorithm} &nbsp;|&nbsp;
              <strong>Hidden SHA-256 Digests (incl. decoys):</strong>{' '}
              {String(activeVerified.hidden_digest_count)}
              {tokenInput.length > 0 && (
                <>
                  <br />
                  <strong>Public Wire Token:</strong> {tokenInput}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
