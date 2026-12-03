import { type ReactNode, useEffect, useRef, useState } from 'react';
import { OrbitalCircleGraph } from './components/canvas/OrbitalCircleGraph';
import { JudgeInspectorDrawer } from './components/inspector/JudgeInspectorDrawer';
import { RecruiterVerifierPortal } from './components/passport/RecruiterVerifierPortal';
import { SpeakerBooth } from './components/speaker-booth/SpeakerBooth';
import { AudienceMorphShell } from './components/storytelling/AudienceMorphShell';
import { DaylightPillarsSection } from './components/storytelling/DaylightPillarsSection';
import { FloatingDockSwitcher } from './components/storytelling/FloatingDockSwitcher';
import { SeasatsScrollStage } from './components/storytelling/SeasatsScrollStage';
import { SplitScrollStory } from './components/storytelling/SplitScrollStory';
import { useBatteryAdaptiveMotion } from './hooks/useBatteryAdaptiveMotion';
import { useLenisSmoothScroll } from './hooks/useLenisSmoothScroll';
import {
  ApiRequestError,
  fetchCurrentUser,
  fetchMyAchievements,
  fetchMySpeakingSessions,
  fetchMyStudentState,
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
  const [currentUser, setCurrentUser] = useState<AuthUserResponse | null>(null);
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

  const motionBudget = useBatteryAdaptiveMotion();
  useLenisSmoothScroll(motionBudget.shouldAnimate3D);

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

  const refreshStudentWorkspace = async (): Promise<void> => {
    const [state, sessionsResp, achievementsResp] = await Promise.all([
      fetchMyStudentState(),
      fetchMySpeakingSessions(10),
      fetchMyAchievements(),
    ]);
    applyStudentState(state);
    setSavedSessions(sessionsResp.sessions);
    setAchievements(achievementsResp);
  };

  // Hydrate an existing authenticated server-side session across page reloads
  useEffect(() => {
    if (!hasActiveCsrfCookie()) {
      return;
    }
    const controller = new AbortController();
    const isAborted = (): boolean => controller.signal.aborted;

    void fetchCurrentUser()
      .then(async (user) => {
        if (isAborted()) {
          return;
        }
        setCurrentUser(user);
        if (user.role === 'student') {
          const [studentState, sessionsResp, achievementsResp] = await Promise.all([
            fetchMyStudentState(),
            fetchMySpeakingSessions(10),
            fetchMyAchievements(),
          ]);
          if (!isAborted()) {
            applyStudentState(studentState);
            setSavedSessions(sessionsResp.sessions);
            setAchievements(achievementsResp);
          }
        }
      })
      .catch(() => {
        if (!isAborted()) {
          setCurrentUser(null);
          resetStudentState();
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  const handleRegister = async (payload: AuthRegisterRequest): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const session = await registerStudent(payload);
      setCurrentUser(session.user);
      setVerifiedPassport(null);
      await refreshStudentWorkspace();
    } catch (error) {
      setAuthError(
        error instanceof ApiRequestError
          ? error.detail
          : 'Unable to create account right now. Please try again.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (payload: AuthLoginRequest): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const session = await loginUser(payload);
      setCurrentUser(session.user);
      setVerifiedPassport(null);
      if (session.user.role === 'student') {
        await refreshStudentWorkspace();
      }
    } catch (error) {
      setAuthError(
        error instanceof ApiRequestError
          ? error.detail
          : 'Invalid email or password.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async (): Promise<void> => {
    setAuthBusy(true);
    setAuthError(null);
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
      setAuthError('Create an account or sign in above to join campus circles.');
      return;
    }
    const action = joinedCircles.includes(circleId) ? 'leave' : 'join';
    setJoinedCircles((current) =>
      action === 'leave' ? current.filter((id) => id !== circleId) : [...current, circleId],
    );
    setPassportDirty(true);

    enqueueMutation(async () => {
      try {
        const persisted = await updateMyCircle(circleId, action);
        applyStudentState(persisted);
      } catch {
        await refreshStudentWorkspace().catch(() => undefined);
      }
    });
  };

  const handlePauseOnLoss = (): void => {
    if (currentUser === null) {
      return;
    }
    setStreakPaused(true);

    enqueueMutation(async () => {
      try {
        const persisted = await pauseMyStreak();
        applyStudentState(persisted);
      } catch {
        await refreshStudentWorkspace().catch(() => undefined);
      }
    });
  };

  const handleSessionCompleted = async (): Promise<void> => {
    setPassportDirty(true);
    try {
      await refreshStudentWorkspace();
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
  const activeStudentRole =
    currentUser !== null
      ? currentUser.college_id === 'col_independent' || currentUser.college_id === null
        ? 'Independent Student Workspace'
        : `Campus Tenant · ${currentUser.college_id}`
      : 'Sign in above to save verified progress';

  return (
    <>
      <header className="site-header seasats-header">
        <div className="container header-inner">
          <a href="#main-content" className="brand-mark">
            <span className="brand-cube" aria-hidden="true">
              IX
            </span>
            <span className="brand-title">InteractUp Nexus</span>
          </a>

          <nav className="header-nav" aria-label="Primary page sections">
            <a className="header-nav-link" href="#daylight-pillars-section">
              Pillars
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
          </nav>
        </div>
      </header>

      <main id="main-content" className="main-fullbleed">
        {/* 1 & 2. Full-Bleed Atmospheric Scroll-Choreographed 3D Stage + Floating PiP Windows */}
        <SeasatsScrollStage
          activeAudience={audienceId}
          motionBudget={motionBudget}
          currentUser={currentUser}
          authBusy={authBusy}
          authError={authError}
          streakCount={streakCount}
          streakPaused={streakPaused}
          savedSessionCount={savedSessions.length}
          onRegister={handleRegister}
          onLogin={handleLogin}
          onLogout={handleLogout}
        />

        {/* 4. High-Contrast Daylight Editorial Section ("Engineered for every ambition") */}
        <DaylightPillarsSection
          reducedMotion={motionBudget.reducedMotion}
          savedSessionCount={savedSessions.length}
          joinedCirclesCount={joinedCircles.length}
          streakCount={streakCount}
        />

        {/* Borderless Interactive SaaS Workspaces */}
        <div className="container main-content workspace-flow">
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
      </main>

      <footer className="site-footer seasats-footer">
        <div className="container footer-inner">
          <span>InteractUp Nexus &middot; Verified Youth Growth &amp; Opportunity Platform</span>
          <span>Privacy-first credentials for students, campuses &amp; hiring teams</span>
        </div>
      </footer>

      {/* 3. Signature Seasats Bottom-Center Floating Pill Switcher Dock */}
      <FloatingDockSwitcher
        activeAudience={audienceId}
        onSelectAudience={setAudienceId}
        reducedMotion={motionBudget.reducedMotion}
      />

      <JudgeInspectorDrawer
        motionBudget={motionBudget}
        verifiedPassport={verifiedPassport}
        streakCount={streakCount}
        joinedCircles={joinedCircles}
        studentId={activeStudentId}
        studentName={activeStudentName}
      />
    </>
  );
}
