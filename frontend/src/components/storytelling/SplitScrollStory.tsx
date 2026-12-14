import { useEffect, useMemo, useRef, useState } from 'react';
import { type MotionValue, motion, useMotionValueEvent, useScroll } from 'framer-motion';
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

function KineticTextReveal({ text, progress, reducedMotion }: KineticTextRevealProps) {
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
      // Keep the unrevealed text legible against the workspace surface.
      const opacity = 0.74 + t * 0.26;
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
            style={{ opacity: 0.74, transform: 'translate3d(0, 4px, 0)' }}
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
}: StoryChapterCardProps) {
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

function MilestoneArtifactSvg({ id }: { readonly id: StoryMilestoneId }) {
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
        <rect x="12" y="12" width="336" height="166" rx="10" fill="#F8F7FC" stroke="#D8D4E8" />
        <line x1="28" y1="142" x2="332" y2="142" stroke="#C5C2D4" strokeDasharray="4 4" />
        {heights.map((barHeight, index) => {
          const x = 36 + index * 22;
          const y = 142 - barHeight;
          const fill = index === 6 || index === 8 ? '#6033DE' : '#9F85F0';
          return <rect key={index} x={x} y={y} width="12" height={barHeight} rx="3" fill={fill} />;
        })}
        <text x="28" y="34" fill="#484654" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="11">
          Illustrative · 142 WPM
        </text>
        <text x="236" y="34" fill="#0B6E4F" fontFamily="Inter, sans-serif" fontWeight="700" fontSize="11">
          Example: 0 Fillers
        </text>
        <text x="28" y="164" fill="#585666" fontFamily="Inter, sans-serif" fontSize="10">
          Example scores · Not a real session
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
        <rect x="12" y="12" width="336" height="166" rx="10" fill="#F8F7FC" stroke="#D8D4E8" />
        <path
          d="M38 144 L106 144 L106 116 L176 116 L176 86 L248 86 L248 56 L322 56"
          stroke="#6033DE"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <circle cx="106" cy="116" r="6" fill="#7C56E8" />
        <circle cx="176" cy="86" r="6" fill="#7C56E8" />
        <circle cx="248" cy="56" r="9" fill="#FFFFFF" stroke="#0B6E4F" strokeWidth="3" />
        <rect x="176" y="114" width="152" height="44" rx="8" fill="#FFFFFF" stroke="#0B6E4F" />
        <text x="190" y="133" fill="#0B6E4F" fontFamily="Inter, sans-serif" fontWeight="700" fontSize="10">
          Pause-on-Loss Protected
        </text>
        <text x="190" y="149" fill="#17161D" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="11">
          Sample 42-Day Rung
        </text>
        <text x="28" y="36" fill="#484654" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="11">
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
        <rect x="12" y="12" width="336" height="166" rx="10" fill="#F8F7FC" stroke="#D8D4E8" />
        <ellipse cx="180" cy="100" rx="122" ry="48" stroke="#C5C2D4" strokeDasharray="4 4" />
        <line x1="180" y1="100" x2="88" y2="70" stroke="#6033DE" strokeWidth="1.8" />
        <line x1="180" y1="100" x2="274" y2="70" stroke="#D97706" strokeWidth="1.8" />
        <line x1="180" y1="100" x2="180" y2="148" stroke="#0B6E4F" strokeWidth="1.8" />
        <circle cx="180" cy="100" r="18" fill="#FFFFFF" stroke="#6033DE" strokeWidth="2.5" />
        <circle cx="88" cy="70" r="10" fill="#6033DE" />
        <circle cx="274" cy="70" r="10" fill="#D97706" />
        <circle cx="180" cy="148" r="10" fill="#0B6E4F" />
        <text x="42" y="54" fill="#17161D" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="10">
          Wellness
        </text>
        <text x="242" y="54" fill="#17161D" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="10">
          Launchpad
        </text>
        <text x="156" y="170" fill="#0B6E4F" fontFamily="Inter, sans-serif" fontWeight="700" fontSize="10">
          Fluency
        </text>
        <text x="28" y="32" fill="#484654" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="10">
          Campus Circles · Concept Illustration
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
      <rect x="12" y="12" width="336" height="166" rx="10" fill="#F8F7FC" stroke="#D8D4E8" />
      <rect x="26" y="46" width="146" height="114" rx="8" fill="#FFFFFF" stroke="#0B6E4F" />
      <text x="38" y="68" fill="#0B6E4F" fontFamily="Inter, sans-serif" fontWeight="700" fontSize="10">
        Shared with Recruiters
      </text>
      <text x="38" y="92" fill="#17161D" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="10">
        Tier: Keynote
      </text>
      <text x="38" y="114" fill="#17161D" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="10">
        Example: 42 days
      </text>
      <text x="38" y="136" fill="#17161D" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="10">
        Example: 1,280 pts
      </text>

      <rect x="188" y="46" width="146" height="114" rx="8" fill="#FFFFFF" stroke="#A61B3A" />
      <text x="200" y="68" fill="#A61B3A" fontFamily="Inter, sans-serif" fontWeight="700" fontSize="10">
        Sealed Private Vault
      </text>
      <text x="200" y="92" fill="#484654" fontFamily="Inter, sans-serif" fontSize="10">
        Demerits: Hidden
      </text>
      <text x="200" y="114" fill="#484654" fontFamily="Inter, sans-serif" fontSize="10">
        Coach Notes: Hidden
      </text>
      <text x="200" y="136" fill="#484654" fontFamily="Inter, sans-serif" fontSize="10">
        Email: Hidden
      </text>
      <text x="28" y="32" fill="#484654" fontFamily="Inter, sans-serif" fontWeight="600" fontSize="10">
        Illustrative Passport · Not Verified
      </text>
    </svg>
  );
}

// The stage follows all chapters in the stacked layout, so only explicit selections apply.
const stackedStory = '(max-width: 900px)';

export function SplitScrollStory({ reducedMotion }: SplitScrollStoryProps) {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const chapterNodesRef = useRef<(HTMLElement | null)[]>([]);
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const manualLockUntilRef = useRef<number>(0);

  useEffect(() => {
    const stacked = window.matchMedia(stackedStory);
    let rafId = 0;

    const syncChapterWithScroll = (): void => {
      rafId = 0;
      if (stacked.matches || performance.now() < manualLockUntilRef.current) {
        return;
      }
      const section = sectionRef.current;
      if (section === null) {
        return;
      }
      const sectionRect = section.getBoundingClientRect();
      if (sectionRect.bottom < 0 || sectionRect.top > window.innerHeight) {
        return;
      }

      const anchorY = window.innerHeight * 0.42;
      let bestIndex = 0;
      let bestDistance = Number.POSITIVE_INFINITY;

      chapterNodesRef.current.forEach((node, index) => {
        if (node === null) {
          return;
        }
        const rect = node.getBoundingClientRect();
        const centerY = rect.top + rect.height * 0.5;
        const distance = Math.abs(centerY - anchorY);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });

      setActiveIndex((prev) => (prev === bestIndex ? prev : bestIndex));
    };

    const scheduleSync = (): void => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(syncChapterWithScroll);
      }
    };

    window.addEventListener('scroll', scheduleSync, { passive: true });
    window.addEventListener('resize', scheduleSync, { passive: true });
    syncChapterWithScroll();

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('scroll', scheduleSync);
      window.removeEventListener('resize', scheduleSync);
    };
  }, []);

  const activeMilestone = IMPACT_STORY_MILESTONES[activeIndex] ?? IMPACT_STORY_MILESTONES[0];

  const handleSelectMilestone = (index: number): void => {
    manualLockUntilRef.current = performance.now() + 750;
    setActiveIndex(index);
    if (window.matchMedia(stackedStory).matches) {
      stageRef.current?.focus({ preventScroll: true });
      stageRef.current?.scrollIntoView({
        block: 'center',
        behavior: reducedMotion ? 'instant' : 'smooth',
      });
    }
  };

  const slideTransition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.42, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <section
      ref={sectionRef}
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
                handleSelectMilestone(index);
              }}
              registerNode={(node) => {
                chapterNodesRef.current[index] = node;
              }}
            />
          ))}
        </div>

        <aside className="story-stage-col" aria-label="Pinned InteractUp milestone artifact stage">
          <div
            ref={stageRef}
            tabIndex={-1}
            className="story-stage-sticky"
            data-testid="pinned-story-stage"
          >
            <div className="story-stage-top">
              {activeMilestone !== undefined && (
                <div className="story-stage-controls">
                  <span className="metric-label">{activeMilestone.stageLabel}</span>
                  <span className="story-stage-direction-hint">
                    Stage {activeMilestone.stepNumber} / 04
                  </span>
                </div>
              )}

              <div className="story-progress-rail" aria-hidden="true">
                <motion.div
                  className="story-progress-shuttle"
                  animate={{ x: `${String(activeIndex * 100)}%` }}
                  transition={slideTransition}
                />
              </div>
            </div>

            <div className="story-horizontal-viewport">
              <motion.div
                className="story-horizontal-track"
                animate={{ x: `-${String(activeIndex * 100)}%` }}
                transition={slideTransition}
              >
                {IMPACT_STORY_MILESTONES.map((milestone, index) => {
                  const isSlideActive = index === activeIndex;
                  return (
                    <div
                      key={milestone.id}
                      className="story-horizontal-slide"
                      aria-hidden={!isSlideActive}
                    >
                      <div
                        className="story-artifact-frame"
                        {...(isSlideActive ? { 'data-testid': 'active-story-artifact' } : {})}
                      >
                        <div className="artifact-header">
                          <div>
                            <span className="metric-label">{milestone.artifactMetricLabel}</span>
                            <h3 className="artifact-title">{milestone.artifactTitle}</h3>
                          </div>
                          <span className="badge badge-verified">
                            {milestone.artifactMetricValue}
                          </span>
                        </div>

                        <MilestoneArtifactSvg id={milestone.id} />

                        <ul className="artifact-bullet-list">
                          {milestone.artifactBullets.map((bullet) => (
                            <li key={bullet}>{bullet}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  );
                })}
              </motion.div>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
