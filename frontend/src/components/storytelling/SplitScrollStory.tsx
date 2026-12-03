import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import {
  AnimatePresence,
  type MotionValue,
  motion,
  useMotionValueEvent,
  useScroll,
} from 'framer-motion';
import {
  IMPACT_STORY_MILESTONES,
  type StoryMilestone,
  type StoryMilestoneId,
} from '../../data/audiences';

interface SplitScrollStoryProps {
  readonly reducedMotion: boolean;
}

interface KineticTextRevealProps {
  readonly text: string;
  readonly progress: MotionValue<number>;
  readonly reducedMotion: boolean;
}

function KineticTextReveal({ text, progress, reducedMotion }: KineticTextRevealProps): ReactNode {
  const words = useMemo(() => text.split(' '), [text]);
  const spanRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const applyProgress = (latest: number): void => {
    const total = Math.max(1, words.length);
    for (let i = 0; i < words.length; i += 1) {
      const node = spanRefs.current[i];
      if (node === null || node === undefined) {
        continue;
      }
      const start = (i / total) * 0.68;
      const end = Math.min(1, start + 0.28);
      const t = Math.max(0, Math.min(1, (latest - start) / Math.max(0.01, end - start)));
      // Base opacity >= 0.58 preserves > 6.5:1 WCAG AA contrast before illumination
      const opacity = 0.58 + t * 0.42;
      const translateY = (1 - t) * 4;
      node.style.opacity = opacity.toFixed(3);
      node.style.transform = `translate3d(0, ${translateY.toFixed(2)}px, 0)`;
    }
  };

  useEffect(() => {
    if (!reducedMotion) {
      applyProgress(progress.get());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, words]);

  useMotionValueEvent(progress, 'change', (latest) => {
    if (!reducedMotion) {
      applyProgress(latest);
    }
  });

  if (reducedMotion) {
    return (
      <p className="story-kinetic-copy" data-kinetic-mode="static">
        {text}
      </p>
    );
  }

  return (
    <p className="story-kinetic-copy" data-kinetic-mode="scroll-linked">
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, wordIdx) => (
          <span
            key={wordIdx}
            ref={(el) => {
              spanRefs.current[wordIdx] = el;
            }}
            className="kinetic-word kinetic-char"
            style={{ opacity: 0.58, transform: 'translate3d(0, 4px, 0)' }}
          >
            {word}
            {wordIdx < words.length - 1 ? '\u00A0' : ''}
          </span>
        ))}
      </span>
    </p>
  );
}

interface StoryChapterCardProps {
  readonly milestone: StoryMilestone;
  readonly isActive: boolean;
  readonly reducedMotion: boolean;
  readonly onActivate: () => void;
  readonly registerNode: (node: HTMLElement | null) => void;
}

function StoryChapterCard({
  milestone,
  isActive,
  reducedMotion,
  onActivate,
  registerNode,
}: StoryChapterCardProps): ReactNode {
  const chapterRef = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({
    target: chapterRef,
    offset: ['start 0.88', 'end 0.45'],
  });

  const setRefs = (node: HTMLElement | null): void => {
    chapterRef.current = node;
    registerNode(node);
  };

  return (
    <article
      ref={setRefs}
      id={`story-chapter-${milestone.id}`}
      className={`story-chapter${isActive ? ' story-chapter-active' : ''}`}
      data-testid={`story-chapter-${milestone.id}`}
      aria-labelledby={`story-chapter-title-${milestone.id}`}
    >
      <div className="story-chapter-meta">
        <span className="story-step-pill">STAGE {milestone.stepNumber}</span>
        <span className="story-arc-tag">{milestone.stageLabel}</span>
      </div>

      <h3 id={`story-chapter-title-${milestone.id}`} className="story-chapter-title">
        {milestone.headline}
      </h3>
      <p className="story-chapter-sub">{milestone.transformationArc}</p>

      <KineticTextReveal
        text={milestone.kineticCopy}
        progress={scrollYProgress}
        reducedMotion={reducedMotion}
      />

      <div className="story-chapter-footer">
        <span className="story-diagnostic-tag">{milestone.diagnosticTag}</span>
        <button
          type="button"
          className="story-focus-btn"
          aria-pressed={isActive}
          onClick={onActivate}
        >
          {isActive ? 'Pinned on Stage' : 'Preview Artifact'}
        </button>
      </div>
    </article>
  );
}

function MilestoneArtifactSvg({ id }: { readonly id: StoryMilestoneId }): ReactNode {
  if (id === 'speaker-booth') {
    const heights = [22, 44, 68, 92, 54, 86, 108, 72, 98, 60, 82, 46, 30];
    return (
      <svg
        className="artifact-svg"
        viewBox="0 0 360 190"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="30-second Speaking Studio cadence and clarity preview"
      >
        <rect x="12" y="12" width="336" height="166" rx="10" fill="#090A0F" stroke="#252F40" />
        <line x1="28" y1="142" x2="332" y2="142" stroke="#3C4B66" strokeDasharray="4 4" />
        {heights.map((barHeight, index) => {
          const x = 36 + index * 22;
          const y = 142 - barHeight;
          const fill = index === 6 || index === 8 ? '#F59E0B' : '#38BDF8';
          return <rect key={index} x={x} y={y} width="12" height={barHeight} rx="3" fill={fill} />;
        })}
        <text x="28" y="34" fill="#B7C3D6" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">
          Live Cadence · 142 WPM
        </text>
        <text x="242" y="34" fill="#34D399" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">
          0 Filler Words
        </text>
        <text x="28" y="164" fill="#93A2B8" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
          Clarity Score: 96% · Confidence: 94/100
        </text>
      </svg>
    );
  }

  if (id === 'streak-ladder') {
    return (
      <svg
        className="artifact-svg"
        viewBox="0 0 360 190"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Pause-on-Loss Streak Ladder resilience schematic"
      >
        <rect x="12" y="12" width="336" height="166" rx="10" fill="#090A0F" stroke="#252F40" />
        <path
          d="M38 144 L106 144 L106 116 L176 116 L176 86 L248 86 L248 56 L322 56"
          stroke="#F59E0B"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="106" cy="116" r="6" fill="#38BDF8" />
        <circle cx="176" cy="86" r="6" fill="#38BDF8" />
        <circle cx="248" cy="56" r="9" fill="#090A0F" stroke="#34D399" strokeWidth="3" />
        <rect x="176" y="114" width="152" height="44" rx="8" fill="#171D28" stroke="#34D399" />
        <text x="190" y="133" fill="#34D399" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
          Pause-on-Loss Protected
        </text>
        <text x="190" y="149" fill="#F4F6FA" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">
          42-Day Rung Held
        </text>
        <text x="28" y="36" fill="#B7C3D6" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">
          Streak Ladder · Zero-Reset Shield
        </text>
      </svg>
    );
  }

  if (id === 'university-circles') {
    return (
      <svg
        className="artifact-svg"
        viewBox="0 0 360 190"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="University Immersion peer circles network preview"
      >
        <rect x="12" y="12" width="336" height="166" rx="10" fill="#090A0F" stroke="#252F40" />
        <ellipse cx="180" cy="100" rx="122" ry="48" stroke="#3C4B66" strokeDasharray="4 4" />
        <line x1="180" y1="100" x2="88" y2="70" stroke="#38BDF8" strokeWidth="1.5" />
        <line x1="180" y1="100" x2="274" y2="70" stroke="#F59E0B" strokeWidth="1.5" />
        <line x1="180" y1="100" x2="180" y2="148" stroke="#34D399" strokeWidth="1.5" />
        <circle cx="180" cy="100" r="18" fill="#171D28" stroke="#F59E0B" strokeWidth="2.5" />
        <circle cx="88" cy="70" r="10" fill="#38BDF8" />
        <circle cx="274" cy="70" r="10" fill="#F59E0B" />
        <circle cx="180" cy="148" r="10" fill="#34D399" />
        <text x="42" y="54" fill="#F4F6FA" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
          Wellness
        </text>
        <text x="242" y="54" fill="#F4F6FA" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
          Launchpad
        </text>
        <text x="156" y="170" fill="#34D399" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
          Fluency
        </text>
        <text x="28" y="32" fill="#B7C3D6" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
          Delhi University Immersion · 400+ Cases
        </text>
      </svg>
    );
  }

  return (
    <svg
      className="artifact-svg"
      viewBox="0 0 360 190"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Growth Passport selective privacy comparison"
    >
      <rect x="12" y="12" width="336" height="166" rx="10" fill="#090A0F" stroke="#252F40" />
      <rect x="26" y="46" width="146" height="114" rx="8" fill="#10141C" stroke="#34D399" />
      <text x="38" y="68" fill="#34D399" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Shared with Recruiters
      </text>
      <text x="38" y="92" fill="#F4F6FA" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Tier: Keynote
      </text>
      <text x="38" y="114" fill="#F4F6FA" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Streak: 42 days
      </text>
      <text x="38" y="136" fill="#F4F6FA" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Appreciation: 1,280
      </text>

      <rect x="188" y="46" width="146" height="114" rx="8" fill="#10141C" stroke="#FB7185" />
      <text x="200" y="68" fill="#FB7185" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Sealed Private Vault
      </text>
      <text x="200" y="92" fill="#93A2B8" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Demerits: Hidden
      </text>
      <text x="200" y="114" fill="#93A2B8" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Coach Notes: Hidden
      </text>
      <text x="200" y="136" fill="#93A2B8" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Email: Hidden
      </text>
      <text x="28" y="32" fill="#B7C3D6" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
        Verified Growth Passport · Privacy Guaranteed
      </text>
    </svg>
  );
}

export function SplitScrollStory({ reducedMotion }: SplitScrollStoryProps): ReactNode {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const chapterNodesRef = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idxAttr = entry.target.getAttribute('data-story-index');
            if (idxAttr !== null) {
              const parsed = Number.parseInt(idxAttr, 10);
              if (!Number.isNaN(parsed)) {
                setActiveIndex(parsed);
              }
            }
          }
        }
      },
      {
        rootMargin: '-28% 0px -46% 0px',
        threshold: 0.2,
      },
    );

    const nodes = chapterNodesRef.current;
    nodes.forEach((node, index) => {
      if (node !== null) {
        node.setAttribute('data-story-index', String(index));
        observer.observe(node);
      }
    });

    return () => {
      observer.disconnect();
    };
  }, []);

  const activeMilestone = IMPACT_STORY_MILESTONES[activeIndex] ?? IMPACT_STORY_MILESTONES[0];

  const handleSelectMilestone = (index: number): void => {
    setActiveIndex(index);
    const targetNode = chapterNodesRef.current[index];
    if (targetNode !== null && targetNode !== undefined) {
      targetNode.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  return (
    <section
      id="impact-story-section"
      className="editorial-section editorial-band-subtle story-section"
      aria-labelledby="story-section-heading"
    >
      <div className="section-header">
        <div>
          <span className="section-kicker">How Students Grow</span>
          <h2 id="story-section-heading" className="section-title">
            From Stage Fear to Verified Career Proof
          </h2>
          <p className="section-subtitle">
            Follow a builder&apos;s journey across four connected milestones—from first 30-second
            rehearsal to private, recruiter-ready credentials.
          </p>
        </div>
      </div>

      <div className="story-split-grid">
        <div className="story-chapters-col">
          {IMPACT_STORY_MILESTONES.map((milestone, index) => (
            <StoryChapterCard
              key={milestone.id}
              milestone={milestone}
              isActive={index === activeIndex}
              reducedMotion={reducedMotion}
              onActivate={() => {
                setActiveIndex(index);
              }}
              registerNode={(node) => {
                chapterNodesRef.current[index] = node;
              }}
            />
          ))}
        </div>

        <aside className="story-stage-col" aria-label="Pinned InteractUp milestone artifact stage">
          <div className="story-stage-sticky" data-testid="pinned-story-stage">
            <div className="story-stage-controls" role="group" aria-label="Jump to story milestone">
              {IMPACT_STORY_MILESTONES.map((milestone, index) => (
                <button
                  key={milestone.id}
                  type="button"
                  className="story-step-btn"
                  aria-pressed={index === activeIndex}
                  onClick={() => {
                    handleSelectMilestone(index);
                  }}
                >
                  {milestone.stepNumber}
                </button>
              ))}
            </div>

            {activeMilestone !== undefined && (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeMilestone.id}
                  className="story-artifact-frame"
                  data-testid="active-story-artifact"
                  initial={reducedMotion ? false : { opacity: 0, scale: 0.985 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={reducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.985 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.24,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                >
                  <div className="artifact-header">
                    <div>
                      <span className="metric-label">{activeMilestone.artifactMetricLabel}</span>
                      <h3 className="artifact-title">{activeMilestone.artifactTitle}</h3>
                    </div>
                    <span className="badge badge-verified">
                      {activeMilestone.artifactMetricValue}
                    </span>
                  </div>

                  <MilestoneArtifactSvg id={activeMilestone.id} />

                  <ul className="artifact-bullet-list">
                    {activeMilestone.artifactBullets.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
