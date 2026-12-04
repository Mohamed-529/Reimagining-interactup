import { type ReactNode, useState } from 'react';
import { motion } from 'framer-motion';

interface DaylightPillarsSectionProps {
  readonly reducedMotion: boolean;
  readonly savedSessionCount: number;
  readonly joinedCirclesCount: number;
  readonly streakCount: number;
  readonly onOpenStudio: (hash?: string) => void;
}

type PillarId = 'speaking-studio' | 'orbital-circles' | 'growth-passport';

interface PillarSpec {
  readonly id: PillarId;
  readonly num: string;
  readonly title: string;
  readonly headline: string;
  readonly summary: string;
  readonly detailBullets: readonly [string, string];
  readonly ctaLabel: string;
  readonly ctaHash: string;
}

const PILLARS: readonly PillarSpec[] = [
  {
    id: 'speaking-studio',
    num: '01',
    title: '30s AI Speaking Studio',
    headline: 'Rehearse aloud with real audio capture & honest coaching.',
    summary:
      'Record with your microphone or upload a clip. Every session is audited across pace, filler words, clarity, and rhetorical structure before unlocking credentials.',
    detailBullets: [
      'Real-time voice cadence, filler extraction, and targeted next-drill feedback',
      '5 deterministic evidence checks guarantee authentic earned badges',
    ],
    ctaLabel: 'Open Speaking Studio',
    ctaHash: '#speaker-booth-section',
  },
  {
    id: 'orbital-circles',
    num: '02',
    title: '3D Orbital Peer Circles',
    headline: 'Practice alongside builders who push your voice forward.',
    summary:
      'Join five specialized campus communities—from Impromptu Debates and Startup Launchpad to Mind Nutrients and Wellness Circles—with zero judgment.',
    detailBullets: [
      'Keyboard-accessible 3D orbital stage plus crisp 2D map view',
      'Live cohort schedules, peer appreciation, and Pause-on-Loss momentum',
    ],
    ctaLabel: 'Explore Peer Circles',
    ctaHash: '#spatial-stage-section',
  },
  {
    id: 'growth-passport',
    num: '03',
    title: 'Verifiable Growth Passport',
    headline: 'Prove speaking mastery without exposing practice mistakes.',
    summary:
      'Share a tamper-proof credential link with hiring teams displaying verified fluency, streaks, and earned badges while keeping private coaching logs sealed.',
    detailBullets: [
      'Instant authenticity verification and one-click credential revocation',
      'Zero transmission of private demerits, coaching notes, or personal email',
    ],
    ctaLabel: 'Open Growth Passport',
    ctaHash: '#recruiter-portal-section',
  },
];

export function DaylightPillarsSection({
  reducedMotion,
  savedSessionCount,
  joinedCirclesCount,
  streakCount,
  onOpenStudio,
}: DaylightPillarsSectionProps): ReactNode {
  const [expandedId, setExpandedId] = useState<PillarId>('speaking-studio');

  const resolveLiveMetric = (id: PillarId): string => {
    if (id === 'speaking-studio') {
      return `${String(savedSessionCount)} saved sessions`;
    }
    if (id === 'orbital-circles') {
      return `${String(joinedCirclesCount)} / 5 circles joined`;
    }
    return `${String(streakCount)} day verified streak`;
  };

  return (
    <section
      id="daylight-pillars-section"
      className="daylight-editorial-band"
      aria-labelledby="daylight-pillars-heading"
      data-testid="daylight-pillars-section"
    >
      <div className="container daylight-inner">
        <div className="daylight-header">
          <span className="daylight-eyebrow">BUILT FOR REAL PROGRESSION</span>
          <h2 id="daylight-pillars-heading" className="daylight-heading">
            Engineered for every ambition
          </h2>
          <p className="daylight-lead">
            From your first thirty-second rehearsal to verifiable career proof hiring teams trust,
            three connected surfaces power one authentic student record.
          </p>
        </div>

        <div className="daylight-pillars-grid" role="list" aria-label="InteractUp core pillars">
          {PILLARS.map((pillar) => {
            const isExpanded = expandedId === pillar.id;
            return (
              <article
                key={pillar.id}
                role="listitem"
                className={`daylight-pillar${isExpanded ? ' daylight-pillar-active' : ''}`}
                data-testid={`daylight-pillar-${pillar.id}`}
              >
                <div className="daylight-pillar-top">
                  <span className="daylight-pillar-num">{pillar.num}</span>
                  <span className="daylight-pillar-live">{resolveLiveMetric(pillar.id)}</span>
                </div>

                <h3 className="daylight-pillar-title">{pillar.title}</h3>
                <p className="daylight-pillar-headline">{pillar.headline}</p>
                <p className="daylight-pillar-summary">{pillar.summary}</p>

                <button
                  type="button"
                  className="daylight-expand-btn"
                  aria-expanded={isExpanded}
                  aria-controls={`pillar-detail-${pillar.id}`}
                  onClick={() => {
                    setExpandedId(pillar.id);
                  }}
                >
                  {isExpanded ? 'Showing Capabilities' : 'Inspect Capabilities'}
                </button>

                {isExpanded && (
                  <motion.div
                    id={`pillar-detail-${pillar.id}`}
                    className="daylight-pillar-detail"
                    initial={reducedMotion ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: reducedMotion ? 0 : 0.2, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <ul className="daylight-detail-list">
                      {pillar.detailBullets.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="daylight-cta-link"
                      onClick={() => {
                        onOpenStudio(pillar.ctaHash);
                      }}
                    >
                      {pillar.ctaLabel} &rarr;
                    </button>
                  </motion.div>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
