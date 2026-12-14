import { lazy, Suspense, useCallback, useState, useRef, useEffect } from 'react';
import { useBatteryAdaptiveMotion } from './hooks/useBatteryAdaptiveMotion';
import {
  fetchMyAchievements,
  fetchMySpeakingSessions,
  fetchMyStudentState,
  pauseMyStreak,
  updateMyCircle,
} from './lib/api';
import { Loading, ErrorBox } from './network/UI';
import type { Member } from './network/types';
import type { AudienceId, CircleId, VerifiedPassportSnapshot } from './types/passport';
import { AudienceMorphShell } from './components/storytelling/AudienceMorphShell';
import { SplitScrollStory } from './components/storytelling/SplitScrollStory';
import { LandingPassportPreview } from './components/storytelling/LandingPassportPreview';
import { LandingCadencePreview } from './components/storytelling/LandingCadencePreview';
const OrbitalCircleGraph = lazy(() =>
  import('./components/canvas/OrbitalCircleGraph').then((m) => ({ default: m.OrbitalCircleGraph })),
);
const SpeakerBooth = lazy(() =>
  import('./components/speaker-booth/SpeakerBooth').then((m) => ({ default: m.SpeakerBooth })),
);
const RecruiterVerifierPortal = lazy(() =>
  import('./components/passport/RecruiterVerifierPortal').then((m) => ({
    default: m.RecruiterVerifierPortal,
  })),
);
const Inspector = lazy(() =>
  import('./components/inspector/JudgeInspectorDrawer').then((m) => ({ default: m.JudgeInspectorDrawer })),
);

const SESSION_HISTORY_LIMIT = 10;
type Achievements = Awaited<ReturnType<typeof fetchMyAchievements>>;
function useProfile(student: boolean) {
  const [state, update] = useState<Awaited<ReturnType<typeof fetchMyStudentState>>>();
  const [sessions, setSessions] = useState<Awaited<ReturnType<typeof fetchMySpeakingSessions>>>();
  const [achievements, setAchievements] = useState<Achievements | null>(null);
  const [passportDirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const sequence = useRef(0);

  const refresh = useCallback(
    async (dirty = false) => {
      if (!student) return;
      const key = ++sequence.current;
      try {
        const [profile, history, badges] = await Promise.all([
          fetchMyStudentState(),
          fetchMySpeakingSessions(SESSION_HISTORY_LIMIT),
          fetchMyAchievements(),
        ]);
        if (key !== sequence.current) return;
        update(profile);
        setSessions(history);
        setAchievements(badges);
        setError('');
        if (dirty) setDirty(true);
      } catch {
        if (key === sequence.current) setError('Unable to refresh your progress.');
      }
    },
    [student],
  );
  useEffect(() => {
    void refresh();
    const stop = () => {
      sequence.current += 1;
    };
    return stop;
  }, [refresh]);
  return {
    state,
    sessions: sessions?.sessions ?? [],
    achievements,
    refresh,
    error,
    passportDirty,
    setDirty,
    update,
    sequence,
    setError,
  };
}
function useChanges(
  { state, update, sequence, setDirty, setError }: ReturnType<typeof useProfile>,
  student: boolean,
  signedIn: boolean,
  signIn: Member['signIn'],
) {
  const queue = useRef(Promise.resolve());
  function save(circle?: CircleId) {
    if (!student) {
      if (!signedIn) {
        signIn(
          'register',
          circle
            ? 'Create an account or sign in to join campus circles.'
            : 'Create an account or sign in to protect your speaking streak.',
        );
      } else {
        setError('Student tools require a student account. Sign out above to switch profiles.');
      }
      return;
    }
    if (!state) return;
    queue.current = queue.current.then(async () => {
      try {
        const action = circle && state.joined_circles.includes(circle) ? 'leave' : 'join';
        const result = circle ? await updateMyCircle(circle, action) : await pauseMyStreak();
        sequence.current++;
        update(result);
        setDirty(true);
        setError('');
      } catch {
        setError('Change not confirmed. Refresh your progress and try again.');
      }
    });
  }
  return { save, flush: () => queue.current };
}
function useWorkspace({ user, signIn }: Member) {
  const student = user?.role === 'student';
  const [verifiedPassport, setPassport] = useState<VerifiedPassportSnapshot | null>(null);
  const profile = useProfile(student);
  const changes = useChanges(profile, student, user !== null, signIn);
  const { setDirty } = profile;
  const onPassportUpdated = (snapshot: VerifiedPassportSnapshot) => {
    setPassport(snapshot);
    setDirty(false);
  };
  const revoke = () => {
    setPassport(null);
    setDirty(true);
  };
  const { state, sessions, achievements, refresh, error, passportDirty } = profile;
  return {
    state,
    sessions,
    achievements,
    refresh,
    error,
    passportDirty,
    student,
    ...changes,
    verifiedPassport,
    onPassportUpdated,
    revoke,
  };
}
function Banner({ member }: Readonly<{ member: Member }>) {
  return (
    <section className="studio-banner">
      <div className="studio-banner-copy">
        <span className="cinematic-kicker">Speaking Studio</span>
        <h1 className="studio-banner-heading">Practise, reflect and share.</h1>
        <p className="studio-banner-lead">
          Explore circles, rehearse a pitch or manage your Growth Passport. Guided text practice alone cannot
          earn an audio credential.
        </p>
        <nav className="actions">
          <a href="#spatial-stage-section">Circles</a>
          <a href="#speaker-booth-section">Speaking Studio</a>
          <a href="#recruiter-portal-section">Growth Passport</a>
        </nav>
      </div>
      {!member.user && (
        <button
          className="btn btn-primary"
          data-testid="studio-start-free-btn"
          onClick={() => {
            member.signIn('register');
          }}
        >
          Create Free Account
        </button>
      )}
    </section>
  );
}
interface ToolProps {
  member: Member;
  workspace: ReturnType<typeof useWorkspace>;
}
function Credentials({
  member,
  workspace: w,
  motionBudget,
}: ToolProps & { motionBudget: ReturnType<typeof useBatteryAdaptiveMotion> }) {
  const studentName = member.user?.display_alias ?? 'Guest';
  const studentId = member.user?.student_id ?? 'unauthenticated-preview';
  const joinedCircles = w.state?.joined_circles ?? [];
  const streakCount = w.state?.streak_count ?? 0;
  const debug =
    new URLSearchParams(location.search).get('debug') === '1' && member.user?.role === 'platform_admin';
  return (
    <>
      <RecruiterVerifierPortal
        records={w.achievements?.earned ?? []}
        isAuthenticated={w.student}
        isSignedIn={member.user !== null}
        onRequireAuth={member.signIn}
        studentId={studentId}
        studentName={studentName}
        studentRole={w.student ? 'Student workspace' : 'Sign in to save progress'}
        fluencyTier={w.state?.fluency_tier ?? 'Foundations'}
        reducedMotion={motionBudget.reducedMotion}
        joinedCircles={joinedCircles}
        earnedBadges={w.state?.earned_badges ?? []}
        externalPassport={w.verifiedPassport}
        streakCount={streakCount}
        streakPaused={w.state?.streak_paused ?? false}
        appreciationPoints={w.state?.appreciation_points ?? 0}
        passportDirty={w.passportDirty}
        onPauseOnLoss={() => {
          w.save();
        }}
        onBeforeMint={w.flush}
        onPassportUpdated={w.onPassportUpdated}
        onPassportRevoked={w.revoke}
      />
      {debug && (
        <Inspector
          motionBudget={motionBudget}
          verifiedPassport={w.verifiedPassport}
          streakCount={streakCount}
          joinedCircles={joinedCircles}
          studentId={studentId}
          studentName={studentName}
        />
      )}
    </>
  );
}
function Tools({ member, workspace: w }: Readonly<ToolProps>) {
  const [audience, setAudience] = useState<AudienceId>('students');
  const motionBudget = useBatteryAdaptiveMotion();
  const studentName = member.user?.display_alias ?? 'Guest';
  const joinedCircles = w.state?.joined_circles ?? [];
  return (
    <>
      <AudienceMorphShell
        activeAudience={audience}
        onSelectAudience={setAudience}
        reducedMotion={motionBudget.reducedMotion}
      />
      <SplitScrollStory reducedMotion={motionBudget.reducedMotion} />
      <OrbitalCircleGraph
        activeAudience={audience}
        motionBudget={motionBudget}
        joinedCircles={joinedCircles}
        onToggleJoinCircle={w.save}
      />
      <SpeakerBooth
        isAuthenticated={w.student}
        isSignedIn={member.user !== null}
        onRequireAuth={member.signIn}
        studentName={studentName}
        motionBudget={motionBudget}
        savedSessions={w.sessions}
        achievements={w.achievements}
        onSessionCompleted={(dirty = true) => w.refresh(dirty)}
        onPassportMinted={w.onPassportUpdated}
      />
      <Credentials member={member} workspace={w} motionBudget={motionBudget} />
    </>
  );
}
function Previews({ member, w }: Readonly<{ member: Member; w: ReturnType<typeof useWorkspace> }>) {
  const motion = useBatteryAdaptiveMotion();
  const open = (hash?: string) => {
    if (hash === '#recruiter-portal-section') {
      location.href = '/verify';
      return;
    }
    const targetId = (hash ?? '#speaker-booth-section').replace(/^#/, '');
    const targetEl = document.getElementById(targetId);
    if (targetEl !== null) {
      history.replaceState(null, '', `#${targetId}`);
      targetEl.scrollIntoView({
        behavior: motion.reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
      return;
    }
    location.href = `/studio#${targetId}`;
  };
  return (
    <details className="previews">
      <summary>Microphone check and passport preview</summary>
      <LandingCadencePreview
        reducedMotion={motion.reducedMotion}
        savedSessionCount={w.sessions.filter((s) => s.evidence_status === 'verified').length}
        onOpenStudio={open}
      />
      <LandingPassportPreview
        studentName={member.user?.display_alias ?? 'Guest'}
        streakCount={w.state?.streak_count ?? 0}
        joinedCirclesCount={w.state?.joined_circles.length ?? 0}
        onOpenStudio={open}
      />
    </details>
  );
}
export default function Studio(member: Readonly<Member>) {
  const w = useWorkspace(member);
  return (
    <div className="main-studio">
      <div className="container main-content studio-workspace-shell" data-testid="studio-route-root">
        <Banner member={member} />
        {w.error && (
          <ErrorBox
            message={w.error}
            retry={() => {
              void w.refresh();
            }}
          />
        )}
        <Suspense fallback={<Loading />}>
          <Tools member={member} workspace={w} />
        </Suspense>
        <Previews member={member} w={w} />
      </div>
    </div>
  );
}
