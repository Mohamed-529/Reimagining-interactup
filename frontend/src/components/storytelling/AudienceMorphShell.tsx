import { type KeyboardEvent, type ReactNode, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AUDIENCE_ORDER, AUDIENCE_PROFILES } from '../../data/audiences';
import type { AudienceId } from '../../types/passport';
import { SpotlightCard } from '../ui/SpotlightCard';

interface AudienceMorphShellProps {
  readonly activeAudience: AudienceId;
  readonly onSelectAudience: (audience: AudienceId) => void;
  readonly reducedMotion: boolean;
}

export function AudienceMorphShell({
  activeAudience,
  onSelectAudience,
  reducedMotion,
}: AudienceMorphShellProps): ReactNode {
  const tabRefs = useRef<Partial<Record<AudienceId, HTMLButtonElement | null>>>({});
  const activeProfile = AUDIENCE_PROFILES[activeAudience];

  const activateByIndex = (nextIndex: number): void => {
    const nextId = AUDIENCE_ORDER[nextIndex];
    if (nextId === undefined) {
      return;
    }
    onSelectAudience(nextId);
    tabRefs.current[nextId]?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIndex: number): void => {
    const total = AUDIENCE_ORDER.length;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      activateByIndex((currentIndex + 1) % total);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      activateByIndex((currentIndex - 1 + total) % total);
    } else if (event.key === 'Home') {
      event.preventDefault();
      activateByIndex(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      activateByIndex(total - 1);
    }
  };

  const panelTransition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <section
      id="audience-morph-section"
      className="editorial-section morph-shell"
      aria-labelledby="audience-morph-heading"
    >
      <div className="morph-header">
        <div>
          <span className="section-kicker">Platform Perspectives</span>
          <h2 id="audience-morph-heading" className="section-title">
            Built for every role in the campus-to-career loop
          </h2>
          <p className="section-subtitle">
            Switch audiences to preview how students practice, colleges track cohorts, and hiring
            teams verify communication signal.
          </p>
        </div>

        <div
          className="morph-tablist"
          role="tablist"
          aria-label="Select InteractUp audience lens"
        >
          {AUDIENCE_ORDER.map((id, index) => {
            const profile = AUDIENCE_PROFILES[id];
            const isSelected = id === activeAudience;
            return (
              <button
                key={id}
                ref={(node) => {
                  tabRefs.current[id] = node;
                }}
                id={`audience-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`audience-panel-${id}`}
                tabIndex={isSelected ? 0 : -1}
                className="morph-tab"
                onClick={() => {
                  onSelectAudience(id);
                }}
                onKeyDown={(event) => {
                  handleTabKeyDown(event, index);
                }}
              >
                {isSelected && (
                  <motion.span
                    className="morph-tab-pill"
                    aria-hidden="true"
                    initial={reducedMotion ? false : { opacity: 0.75, scale: 0.94 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={
                      reducedMotion
                        ? { duration: 0 }
                        : { duration: 0.18, ease: [0.22, 1, 0.36, 1] }
                    }
                  />
                )}
                <span className="morph-tab-label">{profile.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={activeProfile.id}
          id={`audience-panel-${activeProfile.id}`}
          role="tabpanel"
          aria-labelledby={`audience-tab-${activeProfile.id}`}
          tabIndex={0}
          className="morph-panel-grid"
          initial={reducedMotion ? false : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
          transition={panelTransition}
        >
          <div className="morph-narrative-col">
            <span className="badge badge-cyan">{activeProfile.signalMetric}</span>
            <h3 className="morph-panel-title">{activeProfile.heroHeadline}</h3>
            <p className="morph-narrative-copy">{activeProfile.narrativeFocus}</p>

            <div className="editorial-kpi-row" aria-label={`${activeProfile.label} impact metrics`}>
              {activeProfile.kpis.map((kpi) => (
                <div key={kpi.label} className="editorial-kpi-item">
                  <span className="editorial-kpi-value">{kpi.value}</span>
                  <span className="editorial-kpi-label">{kpi.label}</span>
                  <p className="metric-detail">{kpi.detail}</p>
                </div>
              ))}
            </div>
          </div>

          <SpotlightCard
            className="morph-module-card"
            spotlightColor={`${activeProfile.accentHex}26`}
            disabled={reducedMotion}
            ariaLabel={activeProfile.featuredModule.title}
          >
            <span className="morph-module-badge">{activeProfile.featuredModule.badge}</span>
            <h3 className="morph-module-title">{activeProfile.featuredModule.title}</h3>
            <p className="morph-module-summary">{activeProfile.featuredModule.summary}</p>
            <ul className="morph-highlight-list">
              {activeProfile.featuredModule.highlights.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="morph-module-actions">
              <a className="btn btn-primary" href={activeProfile.featuredModule.ctaHref}>
                {activeProfile.featuredModule.ctaLabel}
              </a>
            </div>
          </SpotlightCard>
        </motion.div>
      </AnimatePresence>
    </section>
  );
}
