import {
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { AUDIENCE_PROFILES } from '../../data/audiences';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import type {
  AudienceId,
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthUserResponse,
} from '../../types/passport';
import { AcousticTotem3D } from '../canvas/AcousticTotem3D';

interface SeasatsScrollStageProps {
  readonly activeAudience: AudienceId;
  readonly motionBudget: MotionBudgetState;
  readonly currentUser: AuthUserResponse | null;
  readonly authBusy: boolean;
  readonly authError: string | null;
  readonly streakCount: number;
  readonly streakPaused: boolean;
  readonly savedSessionCount: number;
  readonly onRegister: (payload: AuthRegisterRequest) => Promise<void>;
  readonly onLogin: (payload: AuthLoginRequest) => Promise<void>;
  readonly onLogout: () => Promise<void>;
}

const PIP_WAVE_BARS: readonly number[] = [22, 46, 72, 92, 58, 86, 100, 68, 94, 52, 76, 40, 26];

export function SeasatsScrollStage({
  activeAudience,
  motionBudget,
  currentUser,
  authBusy,
  authError,
  streakCount,
  streakPaused,
  savedSessionCount,
  onRegister,
  onLogin,
  onLogout,
}: SeasatsScrollStageProps): ReactNode {
  const stageRef = useRef<HTMLElement>(null);
  const scrollProgressRef = useRef<number>(0);
  const isInViewRef = useRef<boolean>(true);
  const obsidianLayerRef = useRef<HTMLDivElement>(null);
  const mistLayerRef = useRef<HTMLDivElement>(null);
  const amberLayerRef = useRef<HTMLDivElement>(null);
  const fallbackMoverRef = useRef<HTMLDivElement | null>(null);

  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [displayAlias, setDisplayAlias] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');

  const profile = AUDIENCE_PROFILES[activeAudience];
  const allowMotion = motionBudget.shouldAnimate3D;

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end end'],
  });

  // Zero-re-render GPU-composited scroll choreography (strictly opacity & transform on DOM refs)
  const applyScrollChoreography = (latest: number): void => {
    const progress = Math.max(0, Math.min(1, latest));
    scrollProgressRef.current = progress;

    const mistOpacity =
      progress < 0.25
        ? 0.001
        : progress < 0.45
          ? 0.001 + ((progress - 0.25) / 0.2) * 0.999
          : progress < 0.65
            ? 1
            : Math.max(0.001, 1 - (progress - 0.65) / 0.2);
    const amberOpacity =
      progress < 0.62 ? 0.001 : Math.min(1, 0.001 + ((progress - 0.62) / 0.24) * 0.999);
    const obsidianOpacity = Math.max(0.18, 1 - mistOpacity * 0.82 - amberOpacity * 0.82);

    if (obsidianLayerRef.current !== null) {
      obsidianLayerRef.current.style.opacity = obsidianOpacity.toFixed(3);
    }
    if (mistLayerRef.current !== null) {
      mistLayerRef.current.style.opacity = mistOpacity.toFixed(3);
    }
    if (amberLayerRef.current !== null) {
      amberLayerRef.current.style.opacity = amberOpacity.toFixed(3);
    }

    if (fallbackMoverRef.current !== null && allowMotion) {
      let shiftPct = 20;
      if (progress < 0.45) {
        const t = progress / 0.45;
        shiftPct = 20 - 42 * t;
      } else {
        const t = (progress - 0.45) / 0.55;
        shiftPct = -22 + 44 * t;
      }
      fallbackMoverRef.current.style.transform = `translate3d(${shiftPct.toFixed(1)}%, 0, 0)`;
    }
  };

  useMotionValueEvent(scrollYProgress, 'change', applyScrollChoreography);

  useEffect(() => {
    const node = stageRef.current;
    if (node === null || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries[0];
        if (first !== undefined) {
          isInViewRef.current = first.isIntersecting;
        }
      },
      { threshold: 0.02 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, []);

  const handleAuthSubmit = (event: SyntheticEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (authMode === 'register') {
      void onRegister({
        display_alias: displayAlias.trim(),
        email: email.trim(),
        password,
      }).then(() => {
        setPassword('');
      });
    } else {
      void onLogin({
        email: email.trim(),
        password,
      }).then(() => {
        setPassword('');
      });
    }
  };

  const stageStyle = {
    '--hero-accent': profile.accentHex,
  } as CSSProperties;

  return (
    <section
      ref={stageRef}
      className="seasats-stage"
      aria-labelledby="blackbox-hero-heading"
      data-testid="blackbox-stage-frame"
      data-motion-mode={allowMotion ? 'active' : 'reduced'}
      style={stageStyle}
    >
      {/* Full-Viewport Sticky Atmospheric Backdrop + Procedural 3D Centerpiece Totem */}
      <div className="seasats-sticky-viewport" aria-hidden="true">
        <div
          ref={obsidianLayerRef}
          className="seasats-atmosphere-layer seasats-atmosphere-obsidian"
          style={{ opacity: 1 }}
        />
        <div
          ref={mistLayerRef}
          className="seasats-atmosphere-layer seasats-atmosphere-mist"
          style={{ opacity: 0 }}
        />
        <div
          ref={amberLayerRef}
          className="seasats-atmosphere-layer seasats-atmosphere-amber"
          style={{ opacity: 0 }}
        />

        <AcousticTotem3D
          activeAudience={activeAudience}
          scrollProgressRef={scrollProgressRef}
          fallbackMoverRef={fallbackMoverRef}
          isInViewRef={isInViewRef}
          allowMotion={allowMotion}
        />
      </div>

      {/* Scroll-Choreographed Foreground Chapters */}
      <div className="seasats-chapters-flow">
        {/* Chapter 1: Deep Stage Obsidian — Monumental Hero + Inline Auth Ribbon */}
        <div className="container seasats-chapter seasats-chapter-hero">
          <div className="seasats-hero-copy">
            <div className="hero-eyebrow-row">
              <span className="eyebrow blackbox-eyebrow">{profile.heroEyebrow}</span>
              <span className="seasats-chapter-tag">{profile.signalMetric}</span>
              {!allowMotion && (
                <span className="badge badge-cyan" data-testid="motion-budget-badge">
                  Reduced Motion Active
                </span>
              )}
            </div>

            <motion.h1
              key={`${profile.id}-headline`}
              id="blackbox-hero-heading"
              className="seasats-hero-heading"
              initial={allowMotion ? { opacity: 0, y: 14 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: allowMotion ? 0.34 : 0, ease: [0.22, 1, 0.36, 1] }}
            >
              {profile.heroHeadline}
            </motion.h1>

            <p className="seasats-hero-lead">{profile.heroLead}</p>

            {/* Real Student Authentication & Onboarding Glass Ribbon */}
            {currentUser !== null ? (
              <div
                className="seasats-auth-ribbon"
                data-testid="hero-signed-in-bar"
                role="region"
                aria-label="Active student account session"
              >
                <div className="auth-signed-in-row">
                  <div className="auth-signed-in-meta">
                    <span className="auth-signed-in-name" data-testid="signed-in-alias">
                      {currentUser.display_alias}
                    </span>
                    <span className="auth-signed-in-email">{currentUser.email}</span>
                  </div>
                  <div className="auth-mode-switch">
                    <span className="badge badge-verified">Session Active</span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      data-testid="auth-logout-button"
                      disabled={authBusy}
                      onClick={() => {
                        void onLogout();
                      }}
                    >
                      {authBusy ? 'Signing Out...' : 'Sign Out'}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <form
                className="seasats-auth-ribbon"
                data-testid="hero-auth-form"
                aria-label="Student account sign in or registration"
                onSubmit={handleAuthSubmit}
              >
                <div className="auth-bar-header">
                  <span className="identity-label">
                    {authMode === 'register'
                      ? 'Create Your Student Account'
                      : 'Sign In to Your Workspace'}
                  </span>
                  <div className="auth-mode-switch" role="group" aria-label="Account mode">
                    <button
                      type="button"
                      className={`auth-mode-btn${authMode === 'register' ? ' auth-mode-btn-active' : ''}`}
                      data-testid="auth-mode-register"
                      aria-pressed={authMode === 'register'}
                      onClick={() => {
                        setAuthMode('register');
                      }}
                    >
                      Create Account
                    </button>
                    <button
                      type="button"
                      className={`auth-mode-btn${authMode === 'login' ? ' auth-mode-btn-active' : ''}`}
                      data-testid="auth-mode-login"
                      aria-pressed={authMode === 'login'}
                      onClick={() => {
                        setAuthMode('login');
                      }}
                    >
                      Sign In
                    </button>
                  </div>
                </div>

                <div
                  className={`auth-fields-grid${authMode === 'register' ? ' auth-fields-grid-three' : ''}`}
                >
                  {authMode === 'register' && (
                    <div className="identity-field">
                      <label htmlFor="auth-alias-input" className="identity-label">
                        Full Name
                      </label>
                      <input
                        id="auth-alias-input"
                        type="text"
                        className="identity-input"
                        data-testid="auth-alias-input"
                        value={displayAlias}
                        minLength={2}
                        maxLength={64}
                        required
                        placeholder="e.g. Rohan Verma"
                        onChange={(event) => {
                          setDisplayAlias(event.target.value);
                        }}
                      />
                    </div>
                  )}

                  <div className="identity-field">
                    <label htmlFor="auth-email-input" className="identity-label">
                      Email
                    </label>
                    <input
                      id="auth-email-input"
                      type="email"
                      className="identity-input"
                      data-testid="auth-email-input"
                      value={email}
                      required
                      autoComplete="email"
                      placeholder="you@campus.edu"
                      onChange={(event) => {
                        setEmail(event.target.value);
                      }}
                    />
                  </div>

                  <div className="identity-field">
                    <label htmlFor="auth-password-input" className="identity-label">
                      Password (12+ chars)
                    </label>
                    <input
                      id="auth-password-input"
                      type="password"
                      className="identity-input"
                      data-testid="auth-password-input"
                      value={password}
                      minLength={authMode === 'register' ? 12 : 1}
                      maxLength={128}
                      required
                      autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                      placeholder="Min. 12 characters"
                      onChange={(event) => {
                        setPassword(event.target.value);
                      }}
                    />
                  </div>
                </div>

                <div className="auth-bar-actions">
                  <p className="auth-bar-hint">
                    Start clean at 0 streak—earn every badge through verified speaking runs.
                  </p>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    data-testid="auth-submit-button"
                    disabled={authBusy}
                  >
                    {authBusy
                      ? 'Authenticating...'
                      : authMode === 'register'
                        ? 'Create Free Account'
                        : 'Sign In'}
                  </button>
                </div>

                {authError !== null && (
                  <p className="auth-error-text" role="alert" data-testid="auth-error-message">
                    {authError}
                  </p>
                )}
              </form>
            )}

            <div className="hero-actions">
              <a className="btn btn-primary" href={profile.featuredModule.ctaHref}>
                {profile.featuredModule.ctaLabel}
              </a>
              <a className="btn btn-secondary" href="#daylight-pillars-section">
                Explore Platform Pillars
              </a>
            </div>
          </div>

          <div className="seasats-proof-bar" aria-label="InteractUp platform impact">
            <div className="seasats-proof-metric">
              <span className="proof-num">5,000+</span>
              <span className="proof-label">Active student builders</span>
            </div>
            <div className="seasats-proof-metric">
              <span className="proof-num">400+</span>
              <span className="proof-label">Live business &amp; pitch cases</span>
            </div>
            <div className="seasats-proof-metric">
              <span className="proof-num">300+</span>
              <span className="proof-label">Stage-fear breakthroughs</span>
            </div>
            <div className="seasats-proof-metric">
              <span className="proof-num">100% Private</span>
              <span className="proof-label">Practice logs stay completely sealed</span>
            </div>
          </div>
        </div>

        {/* Chapter 2 & 3: Floating Picture-in-Picture (PiP) Showcase Windows Framing the 3D Totem */}
        <div className="container seasats-pip-showcase" aria-label="Live platform capability windows">
          <div className="seasats-pip-row seasats-pip-row-right">
            <article className="seasats-pip-window" data-testid="pip-speaker-booth">
              <div className="pip-window-bar">
                <span className="pip-index">01 · LIVE SPEAKING STUDIO</span>
                <span className="badge badge-verified">Real Audio Ready</span>
              </div>
              <h2 className="pip-title">30-Second Acoustic Stage &amp; Coaching</h2>
              <p className="pip-copy">
                Capture live microphone audio, verify pacing and filler clarity in real time, and
                save every session against 5 transparent evidence checks.
              </p>
              <div className="pip-wave-preview" aria-hidden="true">
                {PIP_WAVE_BARS.map((heightPct, idx) => (
                  <span
                    key={idx}
                    className={`pip-wave-bar${idx === 6 || idx === 8 ? ' pip-wave-bar-accent' : ''}`}
                    style={{ height: `${String(Math.round(heightPct * 0.44))}px` }}
                  />
                ))}
              </div>
              <div className="pip-footer">
                <span className="pip-stat">
                  {savedSessionCount > 0
                    ? `${String(savedSessionCount)} verified sessions saved`
                    : 'Target cadence · 120–165 WPM'}
                </span>
                <a className="pip-link" href="#speaker-booth-section">
                  Open Studio &rarr;
                </a>
              </div>
            </article>

            <article className="seasats-pip-window" data-testid="pip-streak-protection">
              <div className="pip-window-bar">
                <span className="pip-index">02 · STREAK RESILIENCE</span>
                <span className={streakPaused ? 'badge badge-cyan' : 'badge badge-verified'}>
                  {streakPaused ? 'Paused · Rung Held' : 'Zero-Reset Shield'}
                </span>
              </div>
              <h2 className="pip-title">Pause-on-Loss Streak Protection</h2>
              <p className="pip-copy">
                Exam week or a rough rehearsal pauses your momentum without erasing months of
                verified speaking growth.
              </p>
              <div className="pip-streak-strip">
                <div>
                  <span className="pip-mini-label">Active Rung</span>
                  <strong className="pip-mini-value">{String(streakCount)} days</strong>
                </div>
                <div>
                  <span className="pip-mini-label">Status</span>
                  <strong className="pip-mini-value">
                    {streakPaused ? 'Protected' : 'Momentum Ready'}
                  </strong>
                </div>
              </div>
              <div className="pip-footer">
                <span className="pip-stat">5 Interactive Campus Peer Circles</span>
                <a className="pip-link" href="#spatial-stage-section">
                  Explore Circles &rarr;
                </a>
              </div>
            </article>
          </div>

          <div className="seasats-pip-row seasats-pip-row-left">
            <article className="seasats-pip-window" data-testid="pip-recruiter-verify">
              <div className="pip-window-bar">
                <span className="pip-index">03 · CANDIDATE VERIFICATION</span>
                <span className="badge badge-verified">Zero Private Leaks</span>
              </div>
              <h2 className="pip-title">Zero-Leakage Recruiter Verification</h2>
              <p className="pip-copy">
                Hiring teams verify fluency tiers, earned badges, and authentic speaking streaks
                instantly—while coaching notes and practice demerits stay permanently sealed.
              </p>
              <div className="pip-privacy-split">
                <div className="pip-privacy-col">
                  <span className="pip-mini-label">Shared Publicly</span>
                  <strong className="pip-public-item">Fluency · Streak · Badges</strong>
                </div>
                <div className="pip-privacy-col">
                  <span className="pip-mini-label">Private Vault</span>
                  <strong className="pip-private-item">Hidden · Never Shared</strong>
                </div>
              </div>
              <div className="pip-footer">
                <span className="pip-stat">Instant Tamper &amp; Revocation Checks</span>
                <a className="pip-link" href="#recruiter-portal-section">
                  Verify Passport &rarr;
                </a>
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
