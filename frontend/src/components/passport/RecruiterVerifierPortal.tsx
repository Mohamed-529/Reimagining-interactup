import { type PointerEvent, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { INTERACTUP_CIRCLES } from '../../data/circles';
import { ApiRequestError, mintMyPassport, revokeGrowthPassport, verifyGrowthPassport } from '../../lib/api';
import type {
  CircleId,
  FluencyTier,
  PassportVerifyResponse,
  VerifiedPassportSnapshot,
} from '../../types/passport';
import { BorderBeam } from '../ui/BorderBeam';
import { DecryptedText } from '../ui/DecryptedText';
import { SpotlightCard } from '../ui/SpotlightCard';

import { Share, Evidence } from './Share';
import type { AchievementRecordResponse } from '../../types/passport';
interface RecruiterVerifierPortalProps {
  readonly records: readonly AchievementRecordResponse[];
  readonly isAuthenticated: boolean;
  readonly isSignedIn?: boolean;
  readonly onRequireAuth?: (mode: 'register' | 'login', message?: string) => void;
  readonly studentId: string;
  readonly studentName: string;
  readonly studentRole: string;
  readonly fluencyTier: FluencyTier;
  readonly reducedMotion: boolean;
  readonly joinedCircles: readonly CircleId[];
  readonly earnedBadges: readonly string[];
  readonly externalPassport: VerifiedPassportSnapshot | null;
  readonly streakCount: number;
  readonly streakPaused: boolean;
  readonly appreciationPoints: number;
  readonly passportDirty: boolean;
  readonly onPauseOnLoss: () => void;
  readonly onBeforeMint: () => Promise<void>;
  readonly onPassportUpdated: (snapshot: VerifiedPassportSnapshot) => void;
  readonly onPassportRevoked: () => void;
}

const LADDER_RUNGS: readonly { readonly days: number; readonly label: string }[] = [
  { days: 14, label: '14d Warmup' },
  { days: 30, label: '30d Fluent' },
  { days: 42, label: '42d Keynote' },
  { days: 60, label: '60d Sovereign' },
];

export function RecruiterVerifierPortal({
  isAuthenticated,
  isSignedIn = false,
  onRequireAuth,
  studentId,
  studentName,
  studentRole,
  fluencyTier,
  reducedMotion,
  joinedCircles,
  earnedBadges,
  records,
  externalPassport,
  streakCount,
  streakPaused,
  appreciationPoints,
  passportDirty,
  onPauseOnLoss,
  onBeforeMint,
  onPassportUpdated,
  onPassportRevoked,
}: RecruiterVerifierPortalProps) {
  const [tokenInput, setTokenInput] = useState<string>('');
  const [verifiedToken, setVerifiedToken] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<'none' | 'minting' | 'verifying' | 'revoking'>('none');
  const [recruiterResult, setRecruiterResult] = useState<PassportVerifyResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const prevAuthRef = useRef<{ readonly isAuthenticated: boolean; readonly studentId: string }>({
    isAuthenticated,
    studentId,
  });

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

  // Sync recruiter display when a new passport arrives from Speaker Booth or mint button
  useEffect(() => {
    if (externalPassport !== null) {
      const token = externalPassport.issued.public_presentation_token;
      setTokenInput(token);
      setVerifiedToken(token);
      setRecruiterResult(externalPassport.verified);
      setVerifyError(null);
    }
  }, [externalPassport]);

  // Clear local verifier state on logout or account switch so User A's token never leaks into User B
  useEffect(() => {
    const prev = prevAuthRef.current;
    prevAuthRef.current = { isAuthenticated, studentId };
    const signedOut = prev.isAuthenticated && !isAuthenticated;
    const switchedAccount = prev.isAuthenticated && isAuthenticated && prev.studentId !== studentId;
    if (signedOut || switchedAccount) {
      setTokenInput('');
      setVerifiedToken(null);
      setRecruiterResult(null);
      setVerifyError(null);
    }
  }, [isAuthenticated, studentId]);

  // Support direct recruiter verification URL (?passport=<sd-jwt>)
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const sharedToken = params.get('passport');
    if (sharedToken !== null && sharedToken.trim().length >= 20) {
      const cleaned = sharedToken.trim();
      setTokenInput(cleaned);
      void verifyGrowthPassport(cleaned)
        .then((verified) => {
          setVerifiedToken(cleaned);
          setRecruiterResult(verified);
          setVerifyError(null);
        })
        .catch(() => {
          setVerifiedToken(null);
          setRecruiterResult(null);
          setVerifyError('Shared Growth Passport URL token failed verification, expired, or was revoked.');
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
      : fluencyTier;

  const combinedLocalBadges = Array.from(
    new Set([...earnedBadges, ...joinedCircles.map((id) => INTERACTUP_CIRCLES[id].badgeLabel)]),
  );

  const mintCurrentCandidatePassport = async (): Promise<VerifiedPassportSnapshot> => {
    await onBeforeMint();
    const issued = await mintMyPassport();
    const verified = await verifyGrowthPassport(issued.public_presentation_token);
    const snapshot: VerifiedPassportSnapshot = { issued, verified, source: 'inspector' };
    onPassportUpdated(snapshot);
    return snapshot;
  };

  const handleMintButtonClick = async (): Promise<void> => {
    if (!isAuthenticated) {
      const prompt = 'Create a free student account or sign in to issue a verified Growth Passport.';
      setVerifyError(prompt);
      if (!isSignedIn) {
        onRequireAuth?.('register', prompt);
      }
      return;
    }
    setBusyAction('minting');
    setVerifyError(null);
    try {
      await mintCurrentCandidatePassport();
    } catch {
      setVerifyError('Credential service is temporarily unavailable. Please verify your session and retry.');
    } finally {
      setBusyAction('none');
    }
  };

  const handleLoadAndVerifyCandidateToken = async (): Promise<void> => {
    if (!isAuthenticated) {
      const prompt =
        'Sign in to issue your live credential, or paste any shared candidate token below to verify publicly.';
      setVerifyError(prompt);
      if (!isSignedIn) {
        onRequireAuth?.('register', prompt);
      }
      return;
    }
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
      setVerifiedToken(tokenToVerify);
      setRecruiterResult(verified);
    } catch {
      setVerifiedToken(null);
      setRecruiterResult(null);
      setVerifyError('Could not issue or verify the candidate credential right now. Please try again.');
    } finally {
      setBusyAction('none');
    }
  };

  const handleVerifyPastedToken = async (): Promise<void> => {
    const trimmed = tokenInput.trim();
    if (trimmed.length < 20) {
      setVerifiedToken(null);
      setRecruiterResult(null);
      setVerifyError('Paste a valid candidate Growth Passport token to verify.');
      return;
    }
    setBusyAction('verifying');
    setVerifyError(null);
    try {
      const verified = await verifyGrowthPassport(trimmed);
      setVerifiedToken(trimmed);
      setRecruiterResult(verified);
    } catch (error) {
      setVerifiedToken(null);
      setRecruiterResult(null);
      const reason =
        error instanceof ApiRequestError
          ? `Verification failed (${String(error.status)}): ${error.detail}`
          : 'Unable to reach verification service. Check your connection and retry.';
      setVerifyError(reason);
    } finally {
      setBusyAction('none');
    }
  };

  const handleRevokeActivePassport = async (): Promise<void> => {
    const ownedPassportId = externalPassport?.issued.passport_id;
    if (
      !isAuthenticated ||
      ownedPassportId === undefined ||
      activeVerified === null ||
      activeVerified.passport_id !== ownedPassportId
    ) {
      return;
    }
    setBusyAction('revoking');
    setVerifyError(null);
    try {
      await revokeGrowthPassport(ownedPassportId);
      setVerifiedToken(null);
      setRecruiterResult(null);
      onPassportRevoked();
      setVerifyError(
        'Credential revoked server-side. Click Verify Pasted Token to confirm immediate 401 rejection.',
      );
    } catch {
      setVerifyError('Could not revoke credential. Ensure you own this passport.');
    } finally {
      setBusyAction('none');
    }
  };

  // Never fall back to externalPassport when a pasted/tampered token failed verification or was edited
  const activeVerified: PassportVerifyResponse | null =
    verifyError === null &&
    recruiterResult !== null &&
    verifiedToken !== null &&
    tokenInput.trim() === verifiedToken
      ? recruiterResult
      : null;

  const verifiedClaims = activeVerified?.disclosed_claims;
  const ownHolderName = studentName.trim().length > 0 ? studentName.trim() : 'Guest Builder';
  const verifiedHolderName = activeVerified?.display_alias ?? ownHolderName;
  const displayHolderRole = studentRole.trim() || 'Student Workspace';
  const { displayFluency, displayStreak, displayPoints, displayBadges } = displayClaims(
    verifiedClaims,
    activeFluencyTier,
    streakCount,
    appreciationPoints,
    combinedLocalBadges,
  );

  const unverifiedLabel = verifyError !== null ? 'Verification Failed' : 'Preview';
  const canRevokeActive =
    isAuthenticated &&
    externalPassport !== null &&
    activeVerified !== null &&
    activeVerified.passport_id === externalPassport.issued.passport_id;

  return (
    <section
      id="recruiter-portal-section"
      className="editorial-section portal-section"
      aria-labelledby="passport-section-heading"
    >
      <div className="section-header">
        <div>
          <span className="section-kicker">Growth Passport &amp; Verification</span>
          <h2 id="passport-section-heading" className="section-title">
            Your Growth Passport &amp; Candidate Verification
          </h2>
          <p className="section-subtitle">
            Earn verified speaking streaks on your live credential card, then preview exactly what hiring
            teams verify—with private practice logs kept completely sealed.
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
          {busyAction === 'minting' ? 'Issuing Credential...' : 'Issue Verified Passport'}
        </button>
      </div>

      <div className="portal-grid">
        {/* Left Column: 3D Pointer-Tilt Growth Passport Card + Pause-on-Loss Streak Deck */}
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
              {...(reducedMotion ? {} : { style: { rotateX: springRotateX, rotateY: springRotateY } })}
            >
              <BorderBeam active={!reducedMotion} />
              <div className="passport-3d-header">
                <div>
                  <span className="metric-label">Growth Passport</span>
                  <h3 className="passport-holder-name" data-testid="passport-holder-name">
                    {ownHolderName}
                  </h3>
                  <p className="passport-holder-role" data-testid="passport-holder-role">
                    {displayHolderRole}
                  </p>
                </div>
                <span className="badge badge-verified" data-testid="passport-verified-badge">
                  {credentialLabel(externalPassport)}
                </span>
              </div>

              <div className="passport-3d-stats">
                <div className="passport-stat-cell">
                  <span className="metric-label">Speaking Tier</span>
                  <span className="passport-stat-val">{activeFluencyTier}</span>
                </div>
                <div className="passport-stat-cell">
                  <span className="metric-label">Streak Ladder</span>
                  <span className="passport-stat-val" data-testid="streak-count-value">
                    {String(streakCount)} days
                  </span>
                </div>
                <div className="passport-stat-cell">
                  <span className="metric-label">Appreciation</span>
                  <span className="passport-stat-val">{String(appreciationPoints)} pts</span>
                </div>
              </div>

              <div className="passport-3d-footer">
                <span>{reducedMotion ? 'Static Credential Card' : 'Interactive Credential Card'}</span>
                <span>Tamper-Proof Cryptographic Seal</span>
              </div>
            </motion.article>
          </div>

          {/* Stationary Pause-on-Loss Streak Protection Deck */}
          {isAuthenticated && <Evidence rows={records} />}
          {isAuthenticated && externalPassport && (
            <Share key={externalPassport.issued.passport_id} id={externalPassport.issued.passport_id} />
          )}
          <StreakControls
            streakPaused={streakPaused}
            streakCount={streakCount}
            onPauseOnLoss={onPauseOnLoss}
            disabled={isSignedIn && !isAuthenticated}
          />
        </div>

        {/* Right Column: Company / Recruiter Credential Verification */}
        <div className="recruiter-verifier-col">
          <div className="recruiter-header">
            <h3 className="claim-card-title">Verify Candidate Credential</h3>
            <span className="badge badge-cyan">Live Verification</span>
          </div>

          <div className="booth-transcript-field">
            <label htmlFor="recruiter-token-input" className="metric-label">
              Candidate Verification Token
            </label>
            <textarea
              id="recruiter-token-input"
              data-testid="recruiter-token-input"
              className="booth-textarea recruiter-token-textarea"
              rows={3}
              value={tokenInput}
              placeholder="Paste a candidate's shared passport token, or load the live credential on the left..."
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
              {busyAction === 'verifying' ? 'Verifying Credential...' : 'Load & Verify Candidate Passport'}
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

            {canRevokeActive && (
              <button
                type="button"
                className="btn btn-secondary"
                data-testid="revoke-passport-button"
                disabled={busyAction !== 'none'}
                onClick={() => {
                  void handleRevokeActivePassport();
                }}
              >
                {busyAction === 'revoking' ? 'Revoking...' : 'Revoke Credential'}
              </button>
            )}
          </div>

          {verifyError !== null && (
            <p className="verify-error-banner" role="alert" data-testid="recruiter-verify-error">
              {verifyError}
            </p>
          )}

          {/* Verified Public Highlights + Sealed Private Vault */}
          <div className="recruiter-claims-stack">
            <SpotlightCard
              className="claim-card"
              spotlightColor="rgba(52, 211, 153, 0.14)"
              disabled={reducedMotion}
            >
              <div className="claim-card-header">
                <h4 className="claim-sub-title">Shared with Recruiters &middot; {verifiedHolderName}</h4>
                <span className="badge badge-verified" data-testid="recruiter-status-pill">
                  {activeVerified !== null ? 'Verified Authentic' : unverifiedLabel}
                </span>
              </div>
              <ul className="claim-list">
                <li className="claim-row">
                  <span className="claim-key">Speaking Fluency</span>
                  <DecryptedText
                    text={displayFluency}
                    triggerKey={`${displayFluency}-${String(activeVerified !== null)}`}
                    reducedMotion={reducedMotion}
                    className="claim-val-public"
                    testId="passport-fluency-claim"
                  />
                </li>
                <li className="claim-row">
                  <span className="claim-key">Verified Streak</span>
                  <DecryptedText
                    text={`${displayStreak} days`}
                    triggerKey={`${displayStreak}-${String(activeVerified !== null)}`}
                    reducedMotion={reducedMotion}
                    className="claim-val-public"
                    testId="passport-streak-claim"
                  />
                </li>
                <li className="claim-row">
                  <span className="claim-key">Peer Appreciation</span>
                  <span className="claim-val-public">{displayPoints} pts</span>
                </li>
                <li className="claim-row">
                  <span className="claim-key">Earned Badges &amp; Circles</span>
                  <span className="claim-val-public" data-testid="passport-badges-claim">
                    {displayBadges.length > 0 ? displayBadges.join(', ') : 'None yet'}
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
                <h4 className="claim-sub-title">Private Practice Vault</h4>
                <span className="badge badge-redacted">Never Shared</span>
              </div>
              <ul className="claim-list">
                <li className="claim-row" data-testid="redacted-demerits-shield">
                  <span className="claim-key">Practice Demerits</span>
                  <span className="claim-val-hidden">Hidden &middot; Never Shared</span>
                </li>
                <li className="claim-row">
                  <span className="claim-key">Private Coach Notes</span>
                  <span className="claim-val-hidden">Hidden &middot; Never Shared</span>
                </li>
                <li className="claim-row" data-testid="redacted-email-shield">
                  <span className="claim-key">Personal Email</span>
                  <span className="claim-val-hidden">Hidden &middot; Never Shared</span>
                </li>
              </ul>
            </SpotlightCard>
          </div>

          {activeVerified !== null && (
            <div className="token-box" data-testid="verified-sd-jwt-output">
              <div className="verified-proof-summary">
                <strong>Verified Credential</strong> &middot; Issued for <strong>{verifiedHolderName}</strong>{' '}
                &middot; {String(activeVerified.hidden_digest_count)} private vault items cryptographically
                sealed
              </div>
              {tokenInput.length > 0 && (
                <details className="token-details">
                  <summary>View shareable verification token</summary>
                  <p className="token-raw-value">{tokenInput}</p>
                </details>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function StreakControls({
  streakPaused,
  streakCount,
  onPauseOnLoss,
  disabled,
}: Pick<RecruiterVerifierPortalProps, 'streakPaused' | 'streakCount' | 'onPauseOnLoss'> & {
  readonly disabled: boolean;
}) {
  const streakNote = streakPaused
    ? `Pause-on-Loss active: your ${String(streakCount)}-day rung stays protected with zero reset penalty.`
    : 'Complete verified Speaking Studio runs to climb rungs, or trigger Pause-on-Loss to protect your progress.';
  return (
    <div className="streak-sim-box" aria-label="Pause-on-Loss Streak Controls">
      <div className="streak-sim-top">
        <span className="metric-label">Pause-on-Loss Streak Protection</span>
        <span
          className={streakPaused ? 'badge badge-cyan' : 'badge badge-verified'}
          data-testid="streak-status-badge"
        >
          {streakPaused ? 'Paused · Rung Protected' : 'Active Momentum'}
        </span>
      </div>

      <div className="streak-rungs" aria-label="Streak ladder milestones">
        {LADDER_RUNGS.map((rung) => {
          const unlocked = streakCount >= rung.days;
          return (
            <div key={rung.days} className={`streak-rung${unlocked ? ' streak-rung-unlocked' : ''}`}>
              <span>{rung.label}</span>
            </div>
          );
        })}
      </div>

      <div className="streak-sim-actions">
        <a href="#speaker-booth-section" className="btn btn-primary" data-testid="practice-for-streak-link">
          Practice to Grow Streak
        </a>
        <button
          type="button"
          className="btn btn-secondary"
          data-testid="pause-on-loss-button"
          disabled={disabled}
          onClick={onPauseOnLoss}
        >
          Pause on Loss (Hold Rung)
        </button>
      </div>
      <p className="streak-sim-note" data-testid="streak-sim-note">
        {streakNote}
      </p>
    </div>
  );
}

function displayClaims(
  verifiedClaims: PassportVerifyResponse['disclosed_claims'] | undefined,
  activeFluencyTier: FluencyTier,
  streakCount: number,
  appreciationPoints: number,
  combinedLocalBadges: readonly string[],
) {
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
  const displayBadges = Array.isArray(rawBadges) ? rawBadges : combinedLocalBadges;

  return { displayFluency, displayStreak, displayPoints, displayBadges };
}

function credentialLabel(passport: VerifiedPassportSnapshot | null) {
  if (!passport) return 'Ready to Issue';
  return passport.source === 'speaker-booth' ? 'Verified · Speaking Badge' : 'Verified Credential';
}
