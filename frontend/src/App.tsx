import { lazy, Suspense, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AuthModal, type AuthModalMode } from './components/auth/AuthModal';
const OrbitalCircleGraph = lazy(() => import('./components/canvas/OrbitalCircleGraph').then(module => ({ default: module.OrbitalCircleGraph })));
const JudgeInspectorDrawer = lazy(() => import('./components/inspector/JudgeInspectorDrawer').then(module => ({ default: module.JudgeInspectorDrawer })));
const RecruiterVerifierPortal = lazy(() => import('./components/passport/RecruiterVerifierPortal').then(module => ({ default: module.RecruiterVerifierPortal })));
const SpeakerBooth = lazy(() => import('./components/speaker-booth/SpeakerBooth').then(module => ({ default: module.SpeakerBooth })));
import { AudienceMorphShell } from './components/storytelling/AudienceMorphShell';
import { DaylightPillarsSection } from './components/storytelling/DaylightPillarsSection';
import { FloatingDockSwitcher } from './components/storytelling/FloatingDockSwitcher';
import { LandingCadencePreview } from './components/storytelling/LandingCadencePreview';
import { LandingPassportPreview } from './components/storytelling/LandingPassportPreview';
const SeasatsScrollStage = lazy(() => import('./components/storytelling/SeasatsScrollStage').then(module => ({ default: module.SeasatsScrollStage })));
import { SplitScrollStory } from './components/storytelling/SplitScrollStory';
import { useBatteryAdaptiveMotion } from './hooks/useBatteryAdaptiveMotion';
import { useLenisSmoothScroll } from './hooks/useLenisSmoothScroll';
import { useRoutePath } from './hooks/useRoutePath';
import {
  ApiRequestError,
  fetchMyAchievements,
  fetchMySpeakingSessions,
  fetchMyStudentState,
  fetchSessionBootstrap,
  hasActiveCsrfCookie,
  loginUser,
  logoutUser,
  pauseMyStreak,
  registerStudent,
  updateMyCircle,
} from './lib/api';
import type {
  AudienceId,
  AuthLoginRequest,
  AuthRegisterRequest,
  AuthUserResponse,
  CircleId,
  FluencyTier,
  SpeakerSessionDetailResponse,
  StudentAchievementsResponse,
  StudentPublicStateResponse,
  VerifiedPassportSnapshot,
} from './types/passport';

export function App(): ReactNode {
  const { route, navigateTo } = useRoutePath();
  const [currentUser, setCurrentUser] = useState<AuthUserResponse | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('register');
  const [authBusy, setAuthBusy] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [audienceId, setAudienceId] = useState<AudienceId>('students');
  const [joinedCircles, setJoinedCircles] = useState<readonly CircleId[]>([]);
  const [earnedBadges, setEarnedBadges] = useState<readonly string[]>([]);
  const [fluencyTier, setFluencyTier] = useState<FluencyTier>('Foundations');
  const [streakCount, setStreakCount] = useState<number>(0);
  const [streakPaused, setStreakPaused] = useState<boolean>(false);
  const [appreciationPoints, setAppreciationPoints] = useState<number>(0);
  const [savedSessions, setSavedSessions] = useState<readonly SpeakerSessionDetailResponse[]>([]);
  const [achievements, setAchievements] = useState<StudentAchievementsResponse | null>(null);
  const [verifiedPassport, setVerifiedPassport] = useState<VerifiedPassportSnapshot | null>(null);
  const [passportDirty, setPassportDirty] = useState<boolean>(false);
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const sessionEpochRef = useRef<number>(0);

  const motionBudget = useBatteryAdaptiveMotion();
  useLenisSmoothScroll(motionBudget.shouldAnimate3D);

  const clearAuthError = useCallback((): void => {
    setAuthError(null);
  }, []);

  const openAuthModal = useCallback((mode: AuthModalMode): void => {
    setAuthError(null);
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback((): void => {
    setAuthModalOpen(false);
  }, []);

  const openStudio = useCallback(
    (hash?: string): void => {
      navigateTo('studio', hash);
    },
    [navigateTo],
  );

  const enqueueMutation = (task: () => Promise<void>): void => {
    mutationQueueRef.current = mutationQueueRef.current.then(task, task);
  };

  const flushStudentMutations = (): Promise<void> => mutationQueueRef.current;

  const resetStudentState = (): void => {
    setJoinedCircles([]);
    setEarnedBadges([]);
    setFluencyTier('Foundations');
    setStreakCount(0);
    setStreakPaused(false);
    setAppreciationPoints(0);
    setSavedSessions([]);
    setAchievements(null);
    setVerifiedPassport(null);
    setPassportDirty(false);
  };

  const applyStudentState = (state: StudentPublicStateResponse): void => {
    setJoinedCircles(state.joined_circles);
    setEarnedBadges(state.earned_badges);
    setFluencyTier(state.fluency_tier);
    setStreakCount(state.streak_count);
    setStreakPaused(state.streak_paused);
    setAppreciationPoints(state.appreciation_points);
  };

  const refreshStudentWorkspace = async (expectedEpoch?: number): Promise<void> => {
    const epoch = expectedEpoch ?? sessionEpochRef.current;
    const [state, sessionsResp, achievementsResp] = await Promise.all([
      fetchMyStudentState(),
      fetchMySpeakingSessions(10),
      fetchMyAchievements(),
    ]);
    if (sessionEpochRef.current !== epoch) {
      return;
    }
    applyStudentState(state);
    setSavedSessions(sessionsResp.sessions);
    setAchievements(achievementsResp);
  };

  // Hydrate an existing authenticated server-side session across page reloads (same- & cross-origin)
  useEffect(() => {
    if (!hasActiveCsrfCookie()) {
      return;
    }
    const controller = new AbortController();
    const isAborted = (): boolean => controller.signal.aborted;
    const hydrationEpoch = sessionEpochRef.current;

    void fetchSessionBootstrap()
      .then(async (bootstrap) => {
        if (isAborted() || sessionEpochRef.current !== hydrationEpoch) {
          return;
        }
        if (!bootstrap.authenticated || bootstrap.user === null) {
          setCurrentUser(null);
          resetStudentState();
          return;
        }
        setCurrentUser(bootstrap.user);
        if (bootstrap.user.role === 'student') {
          const [studentState, sessionsResp, achievementsResp] = await Promise.all([
            fetchMyStudentState(),
            fetchMySpeakingSessions(10),
            fetchMyAchievements(),
          ]);
          if (!isAborted() && sessionEpochRef.current === hydrationEpoch) {
            applyStudentState(studentState);
            setSavedSessions(sessionsResp.sessions);
            setAchievements(achievementsResp);
          }
        }
      })
      .catch(() => {
        if (!isAborted() && sessionEpochRef.current === hydrationEpoch) {
          setCurrentUser(null);
          resetStudentState();
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  const handleRegister = async (payload: AuthRegisterRequest): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const session = await registerStudent(payload);
      sessionEpochRef.current += 1;
      const nextEpoch = sessionEpochRef.current;
      setCurrentUser(session.user);
      setVerifiedPassport(null);
      try {
        await refreshStudentWorkspace(nextEpoch);
      } catch {
        // Account is created & authenticated; keep modal closed even if initial workspace refresh lags
      }
      return true;
    } catch (error) {
      setAuthError(
        error instanceof ApiRequestError
          ? error.detail
          : 'Unable to reach authentication service. Please check your connection and try again.',
      );
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (payload: AuthLoginRequest): Promise<boolean> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const session = await loginUser(payload);
      sessionEpochRef.current += 1;
      const nextEpoch = sessionEpochRef.current;
      setCurrentUser(session.user);
      setVerifiedPassport(null);
      if (session.user.role === 'student') {
        try {
          await refreshStudentWorkspace(nextEpoch);
        } catch {
          // User is authenticated; allow modal to close cleanly
        }
      }
      return true;
    } catch (error) {
      setAuthError(
        error instanceof ApiRequestError
          ? error.detail
          : 'Unable to reach authentication service. Please check your connection and try again.',
      );
      return false;
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
    sessionEpochRef.current += 1;
    try {
      await logoutUser();
    } catch {
      // Clear local session view regardless of transient network errors
    } finally {
      setCurrentUser(null);
      resetStudentState();
      setAuthBusy(false);
    }
  };

  const handleToggleJoinCircle = (circleId: CircleId): void => {
    if (currentUser === null) {
      setAuthError('Create an account or sign in to join campus circles.');
      setAuthModalMode('register');
      setAuthModalOpen(true);
      return;
    }
    const previousCircles = joinedCircles;
    const action = previousCircles.includes(circleId) ? 'leave' : 'join';
    const requestEpoch = sessionEpochRef.current;

    setJoinedCircles((current) =>
      action === 'leave'
        ? current.filter((id) => id !== circleId)
        : Array.from(new Set([...current, circleId])),
    );
    setPassportDirty(true);

    enqueueMutation(async () => {
      if (sessionEpochRef.current !== requestEpoch) {
        return;
      }
      try {
        const persisted = await updateMyCircle(circleId, action);
        if (sessionEpochRef.current === requestEpoch) {
          applyStudentState(persisted);
        }
      } catch {
        if (sessionEpochRef.current !== requestEpoch) {
          return;
        }
        try {
          await refreshStudentWorkspace(requestEpoch);
        } catch {
          if (sessionEpochRef.current === requestEpoch) {
            setJoinedCircles(previousCircles);
          }
        }
      }
    });
  };

  const handlePauseOnLoss = (): void => {
    if (currentUser === null) {
      return;
    }
    const previousPaused = streakPaused;
    const requestEpoch = sessionEpochRef.current;
    setStreakPaused(true);

    enqueueMutation(async () => {
      if (sessionEpochRef.current !== requestEpoch) {
        return;
      }
      try {
        const persisted = await pauseMyStreak();
        if (sessionEpochRef.current === requestEpoch) {
          applyStudentState(persisted);
        }
      } catch {
        if (sessionEpochRef.current !== requestEpoch) {
          return;
        }
        try {
          await refreshStudentWorkspace(requestEpoch);
        } catch {
          if (sessionEpochRef.current === requestEpoch) {
            setStreakPaused(previousPaused);
          }
        }
      }
    });
  };

  const handleSessionCompleted = async (markPassportDirty = true): Promise<void> => {
    const requestEpoch = sessionEpochRef.current;
    if (markPassportDirty) {
      setPassportDirty(true);
    }
    try {
      await refreshStudentWorkspace(requestEpoch);
    } catch {
      // Keep current metrics visible if refresh is interrupted
    }
  };

  const handlePassportUpdated = (snapshot: VerifiedPassportSnapshot): void => {
    setVerifiedPassport(snapshot);
    setPassportDirty(false);
    const verifiedStreak = snapshot.verified.disclosed_claims['streak_count'];
    if (typeof verifiedStreak === 'number') {
      setStreakCount(verifiedStreak);
    }
    const verifiedPoints = snapshot.verified.disclosed_claims['appreciation_points'];
    if (typeof verifiedPoints === 'number') {
      setAppreciationPoints(verifiedPoints);
    }
    const verifiedTier = snapshot.verified.disclosed_claims['fluency_tier'];
    if (
      verifiedTier === 'Foundations' ||
      verifiedTier === 'Articulate' ||
      verifiedTier === 'Persuasive' ||
      verifiedTier === 'Keynote'
    ) {
      setFluencyTier(verifiedTier);
    }
  };

  const handlePassportRevoked = (): void => {
    setVerifiedPassport(null);
    setPassportDirty(true);
  };

  const activeStudentName = currentUser?.display_alias ?? 'Guest Builder';
  const activeStudentId = currentUser?.student_id ?? 'unauthenticated-preview';
  const verifiedSessionCount = savedSessions.filter(
    (session) => session.evidence_status === 'verified',
  ).length;
  const activeStudentRole =
    currentUser !== null
      ? currentUser.college_id === 'col_independent' || currentUser.college_id === null
        ? 'Independent Student Workspace'
        : `Campus Tenant · ${currentUser.college_id}`
      : 'Sign in to save verified speaking progress';

  return (
    <Suspense fallback={<div role="status" className="container">Loading experience…</div>}>
      <header className="site-header seasats-header">
        <div className="container header-inner">
          <a
            href="/"
            className="brand-mark"
            onClick={(event) => {
              event.preventDefault();
              navigateTo('landing');
            }}
          >
            <span className="brand-cube" aria-hidden="true">
              IX
            </span>
            <span className="brand-title">InteractUp Nexus</span>
          </a>

          <nav className="header-nav" aria-label="Primary navigation">
            {route === 'landing' ? (
              <>
                <a className="header-nav-link" href="#chapter-speak">
                  Chapters
                </a>
                <a className="header-nav-link" href="#daylight-pillars-section">
                  Pillars
                </a>
                <a className="header-nav-link" href="#cadence-preview-section">
                  30s Preview
                </a>
                <a className="header-nav-link" href="#passport-preview-section">
                  Verify
                </a>
                <a
                  className="header-nav-link header-nav-studio"
                  href="/studio"
                  data-testid="nav-studio-link"
                  onClick={(event) => {
                    event.preventDefault();
                    openStudio();
                  }}
                >
                  Studio
                </a>
              </>
            ) : (
              <>
                <a
                  className="header-nav-link"
                  href="/"
                  data-testid="nav-showcase-link"
                  onClick={(event) => {
                    event.preventDefault();
                    navigateTo('landing');
                  }}
                >
                  &larr; Showcase
                </a>
                <a className="header-nav-link" href="#audience-morph-section">
                  Perspectives
                </a>
                <a className="header-nav-link" href="#spatial-stage-section">
                  Circles
                </a>
                <a className="header-nav-link" href="#speaker-booth-section">
                  Speaking Studio
                </a>
                <a className="header-nav-link" href="#recruiter-portal-section">
                  Growth Passport
                </a>
              </>
            )}
          </nav>

          <div className="header-auth-controls">
            {currentUser !== null ? (
              <div
                className="header-session-pill"
                data-testid="hero-signed-in-bar"
                role="region"
                aria-label="Active student account session"
              >
                <span className="header-session-name" data-testid="signed-in-alias">
                  {currentUser.display_alias}
                </span>
                <button
                  type="button"
                  className="header-signout-btn"
                  data-testid="auth-logout-button"
                  disabled={authBusy}
                  onClick={() => {
                    void handleLogout();
                  }}
                >
                  {authBusy ? 'Signing Out...' : 'Sign Out'}
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className="header-auth-link"
                  data-testid="header-signin-btn"
                  onClick={() => {
                    openAuthModal('login');
                  }}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className="header-auth-cta"
                  data-testid="header-start-free-btn"
                  onClick={() => {
                    openAuthModal('register');
                  }}
                >
                  Start Free
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main id="main-content" className={route === 'landing' ? 'main-fullbleed' : 'main-studio'}>
        {route === 'landing' ? (
          <>
            {/* 1 & 2. Full-Bleed 100vh Cinematic Hero + Pinned Scroll-Choreographed 3D Stage */}
            <SeasatsScrollStage
              activeAudience={audienceId}
              motionBudget={motionBudget}
              currentUser={currentUser}
              streakCount={streakCount}
              streakPaused={streakPaused}
              savedSessionCount={verifiedSessionCount}
              onOpenAuthModal={openAuthModal}
              onOpenStudio={openStudio}
            />

            {/* Daylight Mist Editorial Breath ("Engineered for every ambition") */}
            <DaylightPillarsSection
              reducedMotion={motionBudget.reducedMotion}
              savedSessionCount={savedSessions.length}
              joinedCirclesCount={joinedCircles.length}
              streakCount={streakCount}
              onOpenStudio={openStudio}
            />

            {/* 3. Clean Minimal Interactive Landing Previews (Zero embedded dashboard clutter) */}
            <LandingCadencePreview
              reducedMotion={motionBudget.reducedMotion}
              savedSessionCount={verifiedSessionCount}
              onOpenStudio={openStudio}
            />

            <LandingPassportPreview
              studentName={activeStudentName}
              streakCount={streakCount}
              joinedCirclesCount={joinedCircles.length}
              onOpenStudio={openStudio}
            />
          </>
        ) : (
          <div className="container main-content studio-workspace-shell" data-testid="studio-route-root">
            <section className="studio-banner" aria-labelledby="studio-page-heading">
              <div className="studio-banner-copy">
                <div className="hero-eyebrow-row">
                  <span className="cinematic-kicker">INTERACTUP STUDIO WORKSPACE</span>
                  {!motionBudget.shouldAnimate3D && (
                    <span className="badge badge-cyan" data-testid="motion-budget-badge">
                      Reduced Motion Active
                    </span>
                  )}
                </div>
                <h1 id="studio-page-heading" className="studio-banner-heading">
                  Practice, grow &amp; verify in one private workspace.
                </h1>
                <p className="studio-banner-lead">
                  {currentUser !== null
                    ? `Signed in as ${currentUser.display_alias}. Every speaking session, circle enrollment, and Growth Passport credential saves cleanly to your account.`
                    : 'Explore the 3D Orbital Circles, 30s Speaking Studio, and Recruiter Verifier below. Sign in or create a free account to save verified progress.'}
                </p>
              </div>
              {currentUser === null && (
                <div className="studio-banner-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="studio-start-free-btn"
                    onClick={() => {
                      openAuthModal('register');
                    }}
                  >
                    Create Free Account
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      openAuthModal('login');
                    }}
                  >
                    Sign In
                  </button>
                </div>
              )}
            </section>

            <AudienceMorphShell
              activeAudience={audienceId}
              onSelectAudience={setAudienceId}
              reducedMotion={motionBudget.reducedMotion}
            />

            <SplitScrollStory reducedMotion={motionBudget.reducedMotion} />

            <OrbitalCircleGraph
              activeAudience={audienceId}
              motionBudget={motionBudget}
              joinedCircles={joinedCircles}
              onToggleJoinCircle={handleToggleJoinCircle}
            />

            <SpeakerBooth
              isAuthenticated={currentUser !== null}
              studentName={activeStudentName}
              motionBudget={motionBudget}
              savedSessions={savedSessions}
              achievements={achievements}
              onSessionCompleted={handleSessionCompleted}
              onPassportMinted={handlePassportUpdated}
            />

            <RecruiterVerifierPortal
              isAuthenticated={currentUser !== null}
              studentId={activeStudentId}
              studentName={activeStudentName}
              studentRole={activeStudentRole}
              fluencyTier={fluencyTier}
              reducedMotion={motionBudget.reducedMotion}
              joinedCircles={joinedCircles}
              earnedBadges={earnedBadges}
              externalPassport={verifiedPassport}
              streakCount={streakCount}
              streakPaused={streakPaused}
              appreciationPoints={appreciationPoints}
              passportDirty={passportDirty}
              onPauseOnLoss={handlePauseOnLoss}
              onBeforeMint={flushStudentMutations}
              onPassportUpdated={handlePassportUpdated}
              onPassportRevoked={handlePassportRevoked}
            />
          </div>
        )}
      </main>

      <footer className="site-footer seasats-footer">
        <div className="container footer-inner">
          <span>InteractUp Nexus &middot; Verified Youth Growth &amp; Opportunity Platform</span>
          <span>Privacy-first credentials for students, campuses &amp; hiring teams</span>
        </div>
      </footer>

      {/* Signature Floating Bottom Pill Switcher Dock */}
      <FloatingDockSwitcher
        activeAudience={audienceId}
        onSelectAudience={setAudienceId}
        reducedMotion={motionBudget.reducedMotion}
      />

      {/* Clean Accessible Auth Modal triggered from top-right Sign In / Start Free */}
      <AuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        authBusy={authBusy}
        authError={authError}
        onClose={closeAuthModal}
        onClearError={clearAuthError}
        onRegister={handleRegister}
        onLogin={handleLogin}
      />

      <JudgeInspectorDrawer
        motionBudget={motionBudget}
        verifiedPassport={verifiedPassport}
        streakCount={streakCount}
        joinedCircles={joinedCircles}
        studentId={activeStudentId}
        studentName={activeStudentName}
      />
    </Suspense>
  );
}
