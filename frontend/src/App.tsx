import { type ReactNode, useEffect, useRef, useState } from 'react';
import { OrbitalCircleGraph } from './components/canvas/OrbitalCircleGraph';
import { JudgeInspectorDrawer } from './components/inspector/JudgeInspectorDrawer';
import { RecruiterVerifierPortal } from './components/passport/RecruiterVerifierPortal';
import { SpeakerBooth } from './components/speaker-booth/SpeakerBooth';
import { AudienceMorphShell } from './components/storytelling/AudienceMorphShell';
import { BlackBoxStageHero } from './components/storytelling/BlackBoxStageHero';
import { SplitScrollStory } from './components/storytelling/SplitScrollStory';
import { useBatteryAdaptiveMotion } from './hooks/useBatteryAdaptiveMotion';
import { useLenisSmoothScroll } from './hooks/useLenisSmoothScroll';
import {
  fetchStudentState,
  recordStreakOutcome,
  updateStudentCircle,
} from './lib/api';
import type {
  AudienceId,
  CircleId,
  StudentPublicStateResponse,
  VerifiedPassportSnapshot,
} from './types/passport';

const DEFAULT_STUDENT_ID = 'stu_ananya_2026';
const STUDENT_ID_RE = /^[a-zA-Z0-9_-]{3,64}$/;

function resolveActiveStudentId(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_STUDENT_ID;
  }
  const param = new URLSearchParams(window.location.search).get('student');
  if (param !== null && STUDENT_ID_RE.test(param)) {
    return param;
  }
  return DEFAULT_STUDENT_ID;
}

export function App(): ReactNode {
  const [activeStudentId] = useState<string>(() => resolveActiveStudentId());
  const [studentName, setStudentName] = useState<string>('Ananya Kapoor');
  const [studentRole, setStudentRole] = useState<string>('IIT Delhi · Computer Science');
  const [audienceId, setAudienceId] = useState<AudienceId>('students');
  const [joinedCircles, setJoinedCircles] = useState<readonly CircleId[]>(['fluency-debates']);
  const [streakCount, setStreakCount] = useState<number>(42);
  const [streakPaused, setStreakPaused] = useState<boolean>(false);
  const [appreciationPoints, setAppreciationPoints] = useState<number>(1280);
  const [verifiedPassport, setVerifiedPassport] = useState<VerifiedPassportSnapshot | null>(null);
  const [passportDirty, setPassportDirty] = useState<boolean>(false);
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());

  const motionBudget = useBatteryAdaptiveMotion();
  useLenisSmoothScroll(motionBudget.shouldAnimate3D);

  const enqueueMutation = (task: () => Promise<void>): void => {
    mutationQueueRef.current = mutationQueueRef.current.then(task, task);
  };

  const flushStudentMutations = (): Promise<void> => mutationQueueRef.current;

  const applyStudentState = (state: StudentPublicStateResponse): void => {
    setJoinedCircles(state.joined_circles);
    setStreakCount(state.streak_count);
    setStreakPaused(state.streak_paused);
    setAppreciationPoints(state.appreciation_points);
  };

  useEffect(() => {
    let cancelled = false;
    void fetchStudentState(activeStudentId)
      .then((state) => {
        if (!cancelled) {
          applyStudentState(state);
        }
      })
      .catch(() => {
        // Keep initial state cleanly when frontend is previewed standalone without backend.
      });
    return () => {
      cancelled = true;
    };
  }, [activeStudentId]);

  const handleToggleJoinCircle = (circleId: CircleId): void => {
    const action = joinedCircles.includes(circleId) ? 'leave' : 'join';
    setJoinedCircles((current) =>
      action === 'leave' ? current.filter((id) => id !== circleId) : [...current, circleId],
    );
    setPassportDirty(true);

    enqueueMutation(async () => {
      try {
        const persisted = await updateStudentCircle(activeStudentId, circleId, action);
        applyStudentState(persisted);
      } catch {
        // Retain optimistic UI if offline
      }
    });
  };

  const handleWinMatch = (): void => {
    setStreakCount((prev) => prev + 1);
    setAppreciationPoints((prev) => prev + 35);
    setStreakPaused(false);
    setPassportDirty(true);

    enqueueMutation(async () => {
      try {
        const persisted = await recordStreakOutcome(activeStudentId, 'win');
        applyStudentState(persisted);
      } catch {
        // Retain optimistic UI if offline
      }
    });
  };

  const handlePauseOnLoss = (): void => {
    setStreakPaused(true);

    enqueueMutation(async () => {
      try {
        const persisted = await recordStreakOutcome(activeStudentId, 'loss');
        applyStudentState(persisted);
      } catch {
        // Retain optimistic UI if offline
      }
    });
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
  };

  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <a href="#main-content" className="brand-mark">
            <span className="brand-cube" aria-hidden="true">
              IX
            </span>
            <span className="brand-title">InteractUp Nexus</span>
          </a>

          <nav className="header-nav" aria-label="Primary page sections">
            <a className="header-nav-link" href="#audience-morph-section">
              Overview
            </a>
            <a className="header-nav-link" href="#impact-story-section">
              Journey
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

      <main id="main-content" className="container main-content">
        <BlackBoxStageHero
          activeAudience={audienceId}
          motionBudget={motionBudget}
          studentName={studentName}
          studentRole={studentRole}
          onChangeStudentName={setStudentName}
          onChangeStudentRole={setStudentRole}
        />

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
          studentId={activeStudentId}
          studentName={studentName}
          motionBudget={motionBudget}
          joinedCircles={joinedCircles}
          onPassportMinted={handlePassportUpdated}
        />

        <RecruiterVerifierPortal
          studentId={activeStudentId}
          studentName={studentName}
          studentRole={studentRole}
          reducedMotion={motionBudget.reducedMotion}
          joinedCircles={joinedCircles}
          externalPassport={verifiedPassport}
          streakCount={streakCount}
          streakPaused={streakPaused}
          appreciationPoints={appreciationPoints}
          passportDirty={passportDirty}
          onWinMatch={handleWinMatch}
          onPauseOnLoss={handlePauseOnLoss}
          onBeforeMint={flushStudentMutations}
          onPassportUpdated={handlePassportUpdated}
        />
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span>InteractUp Nexus &middot; Verified Youth Growth &amp; Opportunity Platform</span>
          <span>Privacy-first credentials for students, campuses &amp; hiring teams</span>
        </div>
      </footer>

      <JudgeInspectorDrawer
        motionBudget={motionBudget}
        verifiedPassport={verifiedPassport}
        streakCount={streakCount}
        joinedCircles={joinedCircles}
        studentId={activeStudentId}
        studentName={studentName}
      />
    </>
  );
}
