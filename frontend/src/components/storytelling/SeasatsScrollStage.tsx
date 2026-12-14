import { type CSSProperties, useEffect, useRef } from 'react';
import { motion, useMotionValueEvent, useScroll } from 'framer-motion';
import { AUDIENCE_PROFILES } from '../../data/audiences';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import type { AudienceId, AuthUserResponse } from '../../types/passport';
import { AcousticTotem3D } from '../canvas/AcousticTotem3D';

interface SeasatsScrollStageProps {
  readonly activeAudience: AudienceId;
  readonly motionBudget: MotionBudgetState;
  readonly currentUser: AuthUserResponse | null;
  readonly streakCount: number;
  readonly streakPaused: boolean;
  readonly savedSessionCount: number;
  readonly onOpenAuthModal: (mode: 'register' | 'login') => void;
  readonly onOpenStudio: (hash?: string) => void;
}

interface HeroDisplayCopy {
  readonly kicker: string;
  readonly headlinePrefix: string;
  readonly headlineAccent: string;
  readonly headlineSuffix: string;
  readonly subtitle: string;
}

const HERO_EDITORIAL_COPY: Record<AudienceId, HeroDisplayCopy> = {
  students: {
    kicker: '01 SPEAK · STUDENTS',
    headlinePrefix: 'Momentum with ',
    headlineAccent: 'Pause-on-Loss',
    headlineSuffix: ' Streaks',
    subtitle:
      'Rehearse impromptu pitches in a calm private studio, preserve your consistency through exam weeks, and carry verifiable speaking proof anywhere.',
  },
  colleges: {
    kicker: '02 GROW · COLLEGES',
    headlinePrefix: 'Campus readiness ',
    headlineAccent: 'measured',
    headlineSuffix: ' across cohorts',
    subtitle:
      'Unite Wellness, Fluency, and Startup Launchpad circles across university cohorts while keeping every student’s coaching log completely private.',
  },
  companies: {
    kicker: '03 VERIFY · COMPANIES',
    headlinePrefix: 'Verified voice, ',
    headlineAccent: 'zero',
    headlineSuffix: ' private leaks',
    subtitle:
      'Confirm authentic speaking cadence, earned circle badges, and streak consistency in seconds—without ever exposing practice mistakes or private notes.',
  },
  communities: {
    kicker: 'PEER CIRCLES · COMMUNITIES',
    headlinePrefix: 'High-trust circles for ',
    headlineAccent: 'lasting',
    headlineSuffix: ' craft',
    subtitle:
      'Small-group speaking rituals and Mind Nutrients circles engineered to reward daily courage over vanity metrics.',
  },
};

const MINI_WAVE_BARS: readonly number[] = [24, 48, 76, 94, 62, 88, 100, 70, 92, 54, 78, 42, 26];

function amberAt(progress: number) {
  if (progress < 0.3) return 0.001;
  if (progress < 0.52) return 0.001 + ((progress - 0.3) / 0.22) * 0.999;
  if (progress < 0.68) return 1;
  return Math.max(0.001, 1 - (progress - 0.68) / 0.2);
}

export function SeasatsScrollStage({
  activeAudience,
  motionBudget,
  currentUser,
  streakCount,
  streakPaused,
  savedSessionCount,
  onOpenAuthModal,
  onOpenStudio,
}: SeasatsScrollStageProps) {
  const stageRef = useRef<HTMLElement>(null);
  const scrollProgressRef = useRef<number>(0);
  const isInViewRef = useRef<boolean>(true);
  const tealLayerRef = useRef<HTMLDivElement>(null);
  const amberLayerRef = useRef<HTMLDivElement>(null);
  const obsidianLayerRef = useRef<HTMLDivElement>(null);
  const fallbackMoverRef = useRef<HTMLDivElement | null>(null);

  const profile = AUDIENCE_PROFILES[activeAudience];
  const heroCopy = HERO_EDITORIAL_COPY[activeAudience];
  const allowMotion = motionBudget.shouldAnimate3D;

  const { scrollYProgress } = useScroll({
    target: stageRef,
    offset: ['start start', 'end end'],
  });

  // Sync hero ambient lighting immediately when user switches dock pillar at hero top
  useEffect(() => {
    if (scrollProgressRef.current > 0.14) {
      return;
    }
    const teal = activeAudience === 'students' ? 1 : 0.001;
    const amber = activeAudience === 'colleges' || activeAudience === 'communities' ? 1 : 0.001;
    const obsidian = activeAudience === 'companies' ? 1 : 0.001;
    if (tealLayerRef.current !== null) {
      tealLayerRef.current.style.opacity = String(teal);
    }
    if (amberLayerRef.current !== null) {
      amberLayerRef.current.style.opacity = String(amber);
    }
    if (obsidianLayerRef.current !== null) {
      obsidianLayerRef.current.style.opacity = String(obsidian);
    }
  }, [activeAudience]);

  // Zero-re-render GPU-composited scroll choreography:
  // Deep Ocean Teal (#071318) -> Warm Dusk Amber (#1a1410) -> Deep Obsidian (#090d16)
  const applyScrollChoreography = (latest: number): void => {
    const progress = Math.max(0, Math.min(1, latest));
    scrollProgressRef.current = progress;

    const amberOpacity = amberAt(progress);

    const obsidianOpacity =
      progress < 0.66 ? 0.001 : Math.min(1, 0.001 + ((progress - 0.66) / 0.24) * 0.999);

    const tealOpacity = Math.max(0.08, 1 - amberOpacity * 0.92 - obsidianOpacity * 0.92);

    if (tealLayerRef.current !== null) {
      tealLayerRef.current.style.opacity = tealOpacity.toFixed(3);
    }
    if (amberLayerRef.current !== null) {
      amberLayerRef.current.style.opacity = amberOpacity.toFixed(3);
    }
    if (obsidianLayerRef.current !== null) {
      obsidianLayerRef.current.style.opacity = obsidianOpacity.toFixed(3);
    }

    if (fallbackMoverRef.current !== null && allowMotion) {
      let shiftPct = 0;
      if (progress < 0.28) {
        shiftPct = -22 * (progress / 0.28);
      } else if (progress < 0.64) {
        const t = (progress - 0.28) / 0.36;
        shiftPct = -22 + 44 * t;
      } else {
        const t = (progress - 0.64) / 0.36;
        shiftPct = 22 - 42 * t;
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

  const stageStyle = {
    '--hero-accent': profile.accentHex,
  } as CSSProperties;

  return (
    <section
      ref={stageRef}
      id="showcase-chapters"
      className="seasats-stage"
      aria-labelledby="blackbox-hero-heading"
      data-testid="blackbox-stage-frame"
      data-motion-mode={allowMotion ? 'active' : 'reduced'}
      style={stageStyle}
    >
      {/* Full-Viewport Sticky Atmospheric Backdrop + Pinned 3D Centerpiece */}
      <div className="seasats-sticky-viewport" aria-hidden="true">
        <div
          ref={tealLayerRef}
          className="seasats-atmosphere-layer seasats-atmosphere-teal"
          style={{ opacity: 1 }}
        />
        <div
          ref={amberLayerRef}
          className="seasats-atmosphere-layer seasats-atmosphere-amber"
          style={{ opacity: 0.001 }}
        />
        <div
          ref={obsidianLayerRef}
          className="seasats-atmosphere-layer seasats-atmosphere-obsidian"
          style={{ opacity: 0.001 }}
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
        {/* 1. FULL-BLEED CINEMATIC HERO (100vh) — Zero inline forms or boxed cards */}
        <div className="container seasats-hero-fullscreen">
          <div className="seasats-hero-centered">
            <div className="hero-eyebrow-centered">
              <span className="cinematic-kicker">{heroCopy.kicker}</span>
              {!allowMotion && (
                <span className="badge badge-cyan" data-testid="motion-budget-badge">
                  Reduced Motion Active
                </span>
              )}
            </div>

            <motion.h1
              key={`${activeAudience}-hero`}
              id="blackbox-hero-heading"
              className="cinematic-hero-heading"
              initial={allowMotion ? { opacity: 0, y: 14 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: allowMotion ? 0.42 : 0, ease: [0.22, 1, 0.36, 1] }}
            >
              {heroCopy.headlinePrefix}
              <em className="cinematic-hero-italic">{heroCopy.headlineAccent}</em>
              {heroCopy.headlineSuffix}
            </motion.h1>

            <p className="cinematic-hero-subtitle">{heroCopy.subtitle}</p>

            <div className="cinematic-hero-cta-row">
              {currentUser !== null ? (
                <button
                  type="button"
                  className="btn-cinematic-primary"
                  data-testid="hero-open-studio-cta"
                  onClick={() => {
                    onOpenStudio();
                  }}
                >
                  Enter Speaking Studio &rarr;
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-cinematic-primary"
                  data-testid="hero-start-free-cta"
                  onClick={() => {
                    onOpenAuthModal('register');
                  }}
                >
                  Start Free
                </button>
              )}
              <a className="btn-cinematic-ghost" href="#chapter-speak">
                Explore Chapters &darr;
              </a>
            </div>
          </div>
        </div>

        {/* 2. PINNED SCROLL-CHOREOGRAPHED CHAPTERS — Borderless Hairline HUD Callouts */}
        <div
          className="container seasats-hud-chapters"
          aria-label="Pinned platform telemetry chapters"
        >
          {/* Chapter 01 — SPEAK (Students): Floating HUD on Right, 3D Artifact Panned Left */}
          <div id="chapter-speak" className="hud-chapter-band hud-align-right">
            <article className="hud-callout" data-testid="pip-speaker-booth">
              <div className="hud-pointer-row">
                <span className="hud-hairline-pointer" aria-hidden="true" />
                <span className="hud-chapter-num">01 SPEAK &middot; STUDENTS</span>
              </div>
              <h2 className="hud-chapter-title">Live 30s Speech &amp; Cadence Telemetry</h2>
              <p className="hud-chapter-copy">
                Step onto a calm, private audio stage. Real-time pacing, filler detection, and five
                deterministic evidence checks turn everyday rehearsal into earned mastery.
              </p>

              <div className="hud-wave-strip" aria-hidden="true">
                {MINI_WAVE_BARS.map((heightPct, idx) => (
                  <span
                    key={idx}
                    className={`hud-wave-bar${idx === 6 || idx === 8 ? ' hud-wave-bar-accent' : ''}`}
                    style={{ height: `${String(Math.round(heightPct * 0.36))}px` }}
                  />
                ))}
              </div>

              <dl className="hud-spec-list">
                <div className="hud-spec-row">
                  <dt>Target Cadence</dt>
                  <dd>120–165 WPM</dd>
                </div>
                <div className="hud-spec-row">
                  <dt>Audio Verification</dt>
                  <dd>
                    {savedSessionCount > 0
                      ? `${String(savedSessionCount)} Verified Runs`
                      : '5 Evidence Checks'}
                  </dd>
                </div>
                <div className="hud-spec-row">
                  <dt>Practice Privacy</dt>
                  <dd>Private Claims Excluded</dd>
                </div>
              </dl>

              <button
                type="button"
                className="hud-action-link"
                onClick={() => {
                  onOpenStudio('#speaker-booth-section');
                }}
              >
                Open Speaking Studio &rarr;
              </button>
            </article>
          </div>

          {/* Chapter 02 — GROW (Colleges): Floating HUD on Left, 3D Artifact Panned Right */}
          <div id="chapter-grow" className="hud-chapter-band hud-align-left">
            <article className="hud-callout" data-testid="pip-streak-protection">
              <div className="hud-pointer-row">
                <span className="hud-chapter-num">02 GROW &middot; COLLEGES</span>
                <span className="hud-hairline-pointer" aria-hidden="true" />
              </div>
              <h2 className="hud-chapter-title">Peer Immersion Circles &amp; Streak Protection</h2>
              <p className="hud-chapter-copy">
                Exam week or a heavy semester pauses your streak rung instead of erasing months of
                effort. Grow inside five structured campus circles built for psychological safety.
              </p>

              <dl className="hud-spec-list">
                <div className="hud-spec-row">
                  <dt>Streak Engine</dt>
                  <dd>
                    {streakPaused
                      ? `Paused · ${String(streakCount)}d Held`
                      : `Pause-on-Loss · ${String(streakCount)}d`}
                  </dd>
                </div>
                <div className="hud-spec-row">
                  <dt>Campus Circles</dt>
                  <dd>5 Orbital Peer Rooms</dd>
                </div>
                <div className="hud-spec-row">
                  <dt>Active Network</dt>
                  <dd>5 Peer Circle Formats</dd>
                </div>
              </dl>

              <button
                type="button"
                className="hud-action-link"
                onClick={() => {
                  onOpenStudio('#spatial-stage-section');
                }}
              >
                Explore Orbital Circles &rarr;
              </button>
            </article>
          </div>

          {/* Chapter 03 — VERIFY (Companies): Floating HUD on Right, 3D Artifact Left-Center */}
          <div id="chapter-verify" className="hud-chapter-band hud-align-right">
            <article className="hud-callout" data-testid="pip-recruiter-verify">
              <div className="hud-pointer-row">
                <span className="hud-hairline-pointer" aria-hidden="true" />
                <span className="hud-chapter-num">03 VERIFY &middot; COMPANIES</span>
              </div>
              <h2 className="hud-chapter-title">Tamper-Proof Growth Passport</h2>
              <p className="hud-chapter-copy">
                Share a real, issued credential with hiring teams. The verifier checks fluency
                tiers, speaking consistency, and earned circle badges while private notes remain
                permanently hidden.
              </p>

              <dl className="hud-spec-list">
                <div className="hud-spec-row">
                  <dt>Public Signal</dt>
                  <dd>Fluency &middot; Streak &middot; Badges</dd>
                </div>
                <div className="hud-spec-row">
                  <dt>Private Vault</dt>
                  <dd className="hud-value-emerald">Private Claims Withheld</dd>
                </div>
                <div className="hud-spec-row">
                  <dt>Control</dt>
                  <dd>Instant Revocation</dd>
                </div>
              </dl>

              <button
                type="button"
                className="hud-action-link"
                onClick={() => {
                  onOpenStudio('#recruiter-portal-section');
                }}
              >
                Open Passport Verifier &rarr;
              </button>
            </article>
          </div>
        </div>
      </div>
    </section>
  );
}
