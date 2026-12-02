import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { AUDIENCE_PROFILES } from '../../data/audiences';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import type { AudienceId } from '../../types/passport';
import { BorderBeam } from '../ui/BorderBeam';

interface BlackBoxStageHeroProps {
  readonly activeAudience: AudienceId;
  readonly motionBudget: MotionBudgetState;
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
    const height = 188;
    canvas.width = width;
    canvas.height = height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // Pre-allocate gradient once outside RAF to avoid per-frame GC churn
    const cone = ctx.createRadialGradient(width * 0.5, -18, 12, width * 0.5, height * 0.55, 290);
    cone.addColorStop(0, `${accentHex}38`);
    cone.addColorStop(0.55, `${accentHex}12`);
    cone.addColorStop(1, 'rgba(9, 10, 15, 0)');

    const barCount = 28;
    let rafId = 0;
    let isVisible = true;

    const drawFrame = (timeMs: number): void => {
      const t = timeMs * 0.0018;
      ctx.clearRect(0, 0, width, height);

      ctx.fillStyle = cone;
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = 'rgba(147, 162, 184, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(28, height - 34);
      ctx.lineTo(width - 28, height - 34);
      ctx.stroke();

      const usableWidth = width - 84;
      const step = usableWidth / barCount;
      const barWidth = Math.max(4, step * 0.52);

      for (let i = 0; i < barCount; i += 1) {
        const normalized = i / (barCount - 1);
        const envelope = Math.sin(normalized * Math.PI);
        const harmonic =
          0.5 +
          0.32 * Math.sin(t * 2.1 + i * 0.48) +
          0.18 * Math.cos(t * 3.4 - i * 0.72);
        const amplitude = Math.max(0.14, envelope * harmonic);
        const barHeight = 14 + amplitude * 92;
        const x = 42 + i * step + (step - barWidth) * 0.5;
        const y = height - 34 - barHeight;

        ctx.fillStyle = i % 5 === 0 ? accentHex : 'rgba(244, 246, 250, 0.76)';
        ctx.fillRect(x, y, barWidth, barHeight);
      }

      ctx.fillStyle = 'rgba(183, 195, 214, 0.72)';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillText('STAGE_MIC // 48KHZ', 28, 24);
      ctx.fillText('SSE_TARGET < 300MS', width - 166, 24);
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
        aria-label="Procedural obsidian stage spotlight and live speech waveform preview"
        role="img"
      />
    </div>
  );
}

export function BlackBoxStageHero({
  activeAudience,
  motionBudget,
}: BlackBoxStageHeroProps): ReactNode {
  const containerRef = useRef<HTMLDivElement>(null);
  const profile = AUDIENCE_PROFILES[activeAudience];

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  // Strictly GPU-composited properties only (scale & opacity — zero width/height thrashing)
  const stageScale = useTransform(scrollYProgress, [0, 0.45, 1], [0.955, 1, 0.985]);
  const stageOpacity = useTransform(scrollYProgress, [0, 0.25, 0.9, 1], [0.92, 1, 1, 0.94]);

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
        className="blackbox-frame"
        data-testid="blackbox-stage-frame"
        {...(allowMotion ? { style: { scale: stageScale, opacity: stageOpacity } } : {})}
      >
        <BorderBeam active={allowMotion} />
        <div className="blackbox-topbar">
          <span className="eyebrow blackbox-eyebrow">
            INTERACTUP BLACK-BOX STAGE &bull; {profile.signalMetric}
          </span>
          <span className="badge badge-cyan" data-testid="motion-budget-badge">
            30% MOTION RULE: {allowMotion ? 'ADAPTIVE 60FPS' : 'REDUCED'}
          </span>
        </div>

        <div className="blackbox-body">
          <div className="blackbox-copy">
            <motion.p
              key={`${profile.id}-eyebrow`}
              className="blackbox-kicker"
              initial={allowMotion ? { opacity: 0, y: 8 } : false}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: allowMotion ? 0.28 : 0, ease: [0.22, 1, 0.36, 1] }}
            >
              {profile.heroEyebrow}
            </motion.p>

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

            <div className="hero-actions">
              <a className="btn btn-primary" href={profile.featuredModule.ctaHref}>
                {profile.featuredModule.ctaLabel}
              </a>
              <a className="btn btn-secondary" href="#story-section-heading">
                Read 4-Stage Impact Story
              </a>
            </div>
          </div>

          <div className="blackbox-visual">
            <StageSpotlightCanvas accentHex={profile.accentHex} animate={allowMotion} />
            <div className="blackbox-telemetry-bar">
              <span>FRAME: #090A0F OBSIDIAN GPU-COMPOSITED</span>
              <span>MODE: {motionBudget.reason.toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div className="blackbox-proof-row" aria-label="InteractUp platform proof metrics">
          <div className="proof-pill">
            <span className="proof-num">5,000+</span>
            <span className="proof-label">Active Builders</span>
          </div>
          <div className="proof-pill">
            <span className="proof-num">400+</span>
            <span className="proof-label">Business Cases</span>
          </div>
          <div className="proof-pill">
            <span className="proof-num">300+</span>
            <span className="proof-label">Stage-Fear Breakthroughs</span>
          </div>
          <div className="proof-pill">
            <span className="proof-num">RFC SD-JWT</span>
            <span className="proof-label">Zero Demerit Leakage</span>
          </div>
        </div>
      </motion.div>
    </section>
  );
}
