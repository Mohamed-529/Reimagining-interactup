import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { AUDIENCE_PROFILES } from '../../data/audiences';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import type { AudienceId } from '../../types/passport';
import { BorderBeam } from '../ui/BorderBeam';

interface BlackBoxStageHeroProps {
  readonly activeAudience: AudienceId;
  readonly motionBudget: MotionBudgetState;
  readonly studentName: string;
  readonly studentRole: string;
  readonly onChangeStudentName: (value: string) => void;
  readonly onChangeStudentRole: (value: string) => void;
}

interface SpotlightCanvasProps {
  readonly accentHex: string;
  readonly animate: boolean;
}

function StageSpotlightCanvas({ accentHex, animate }: SpotlightCanvasProps): ReactNode {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      return;
    }

    const width = 640;
    const height = 210;
    canvas.width = width;
    canvas.height = height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Pre-allocate gradient once outside RAF to avoid per-frame GC churn
    const cone = ctx.createRadialGradient(width * 0.5, -10, 12, width * 0.5, height * 0.55, 310);
    cone.addColorStop(0, `${accentHex}30`);
    cone.addColorStop(0.55, `${accentHex}0d`);
    cone.addColorStop(1, 'rgba(9, 10, 15, 0)');

    const barCount = 32;
    let rafId = 0;
    let isVisible = true;

    const drawFrame = (timeMs: number): void => {
      const t = timeMs * 0.0017;
      ctx.clearRect(0, 0, width, height);

      ctx.fillStyle = cone;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(28, height - 32);
      ctx.lineTo(width - 28, height - 32);
      ctx.stroke();

      const usableWidth = width - 76;
      const step = usableWidth / barCount;
      const barWidth = Math.max(4, step * 0.46);

      for (let i = 0; i < barCount; i += 1) {
        const normalized = i / (barCount - 1);
        const envelope = Math.sin(normalized * Math.PI);
        const harmonic =
          0.48 +
          0.32 * Math.sin(t * 2.0 + i * 0.44) +
          0.2 * Math.cos(t * 3.1 - i * 0.68);
        const amplitude = Math.max(0.12, envelope * harmonic);
        const barHeight = 14 + amplitude * 112;
        const x = 38 + i * step + (step - barWidth) * 0.5;
        const y = height - 32 - barHeight;

        ctx.fillStyle = i % 5 === 0 ? accentHex : 'rgba(244, 246, 250, 0.72)';
        ctx.fillRect(x, y, barWidth, barHeight);
      }
    };

    drawFrame(1250);
    if (!animate) {
      return;
    }

    const tick = (now: number): void => {
      if (isVisible) {
        drawFrame(now);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver((entries) => {
        const entry = entries[0];
        if (entry !== undefined) {
          isVisible = entry.isIntersecting;
        }
      });
      observer.observe(canvas);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [accentHex, animate]);

  return (
    <div className="blackbox-canvas-wrap">
      <canvas
        ref={canvasRef}
        className="blackbox-canvas"
        aria-label="Live voice cadence and studio stage waveform preview"
        role="img"
      />
    </div>
  );
}

export function BlackBoxStageHero({
  activeAudience,
  motionBudget,
  studentName,
  studentRole,
  onChangeStudentName,
  onChangeStudentRole,
}: BlackBoxStageHeroProps): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const profile = AUDIENCE_PROFILES[activeAudience];

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  // Strictly GPU-composited properties only (scale & opacity — zero layout thrashing)
  const stageScale = useTransform(scrollYProgress, [0, 0.45, 1], [0.975, 1, 0.99]);
  const stageOpacity = useTransform(scrollYProgress, [0, 0.25, 0.9, 1], [0.95, 1, 1, 0.96]);

  const allowMotion = motionBudget.shouldAnimate3D;
  const accentStyle = {
    '--hero-accent': profile.accentHex,
  } as CSSProperties;

  return (
    <section
      ref={containerRef}
      className="blackbox-hero-section"
      aria-labelledby="blackbox-hero-heading"
      style={accentStyle}
    >
      <motion.div
        className="editorial-hero-shell"
        data-testid="blackbox-stage-frame"
        data-motion-mode={allowMotion ? 'active' : 'reduced'}
        {...(allowMotion ? { style: { scale: stageScale, opacity: stageOpacity } } : {})}
      >
        <div className="hero-editorial-grid">
          <div className="blackbox-copy">
            <div className="hero-eyebrow-row">
              <span className="eyebrow blackbox-eyebrow">{profile.heroEyebrow}</span>
              {!allowMotion && (
                <span className="badge badge-cyan" data-testid="motion-budget-badge">
                  Reduced Motion Active
                </span>
              )}
            </div>

            <motion.h1
              key={`${profile.id}-headline`}
              id="blackbox-hero-heading"
              className="hero-heading blackbox-heading"
              initial={allowMotion ? { opacity: 0, y: 12 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: allowMotion ? 0.34 : 0, ease: [0.22, 1, 0.36, 1] }}
            >
              {profile.heroHeadline}
            </motion.h1>

            <p className="hero-lead">{profile.heroLead}</p>

            {/* Real Student Identity Onboarding Bar */}
            <div
              className="hero-identity-bar"
              role="group"
              aria-label="Personalize your workspace profile"
            >
              <div className="identity-field">
                <label htmlFor="hero-student-name" className="identity-label">
                  Your Name
                </label>
                <input
                  id="hero-student-name"
                  type="text"
                  className="identity-input"
                  data-testid="student-name-input"
                  value={studentName}
                  maxLength={48}
                  placeholder="Enter your name"
                  onChange={(event) => {
                    onChangeStudentName(event.target.value);
                  }}
                />
              </div>
              <div className="identity-field">
                <label htmlFor="hero-student-role" className="identity-label">
                  College or Role
                </label>
                <input
                  id="hero-student-role"
                  type="text"
                  className="identity-input"
                  data-testid="student-role-input"
                  value={studentRole}
                  maxLength={64}
                  placeholder="e.g. IIT Delhi · Student"
                  onChange={(event) => {
                    onChangeStudentRole(event.target.value);
                  }}
                />
              </div>
            </div>

            <div className="hero-actions">
              <a className="btn btn-primary" href={profile.featuredModule.ctaHref}>
                {profile.featuredModule.ctaLabel}
              </a>
              <a className="btn btn-secondary" href="#impact-story-section">
                See How It Works
              </a>
            </div>
          </div>

          <div className="blackbox-visual">
            <BorderBeam active={allowMotion} />
            <div className="hero-stage-header">
              <span className="hero-stage-title">{profile.signalMetric}</span>
              <span className="badge badge-verified">Live Practice Ready</span>
            </div>
            <StageSpotlightCanvas accentHex={profile.accentHex} animate={allowMotion} />
            <div className="hero-stage-caption">
              <span>Private rehearsal · Instant pace &amp; clarity coaching</span>
              <span>Active profile: {studentName.trim() || 'Guest Builder'}</span>
            </div>
          </div>
        </div>

        <div className="editorial-proof-strip" aria-label="InteractUp platform impact">
          <div className="editorial-proof-item">
            <span className="proof-num">5,000+</span>
            <span className="proof-label">Active student builders</span>
          </div>
          <div className="editorial-proof-item">
            <span className="proof-num">400+</span>
            <span className="proof-label">Live business &amp; pitch cases</span>
          </div>
          <div className="editorial-proof-item">
            <span className="proof-num">300+</span>
            <span className="proof-label">Stage-fear breakthroughs</span>
          </div>
          <div className="editorial-proof-item">
            <span className="proof-num">100% Private</span>
            <span className="proof-label">Practice logs never reach recruiters</span>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
