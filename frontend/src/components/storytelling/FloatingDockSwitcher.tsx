import { type KeyboardEvent, type ReactNode, useRef } from 'react';
import { motion } from 'framer-motion';
import type { AudienceId } from '../../types/passport';

interface DockItem {
  readonly id: AudienceId;
  readonly index: string;
  readonly action: string;
  readonly role: string;
  readonly targetHref: string;
}

const DOCK_ITEMS: readonly DockItem[] = [
  {
    id: 'students',
    index: '01',
    action: 'SPEAK',
    role: 'STUDENTS',
    targetHref: '#speaker-booth-section',
  },
  {
    id: 'colleges',
    index: '02',
    action: 'GROW',
    role: 'COLLEGES',
    targetHref: '#spatial-stage-section',
  },
  {
    id: 'companies',
    index: '03',
    action: 'VERIFY',
    role: 'COMPANIES',
    targetHref: '#recruiter-portal-section',
  },
];

interface FloatingDockSwitcherProps {
  readonly activeAudience: AudienceId;
  readonly onSelectAudience: (audience: AudienceId) => void;
  readonly reducedMotion: boolean;
}

export function FloatingDockSwitcher({
  activeAudience,
  onSelectAudience,
  reducedMotion,
}: FloatingDockSwitcherProps): ReactNode {
  const btnRefs = useRef<Partial<Record<AudienceId, HTMLButtonElement | null>>>({});

  const activeDockId: AudienceId =
    activeAudience === 'communities' ? 'colleges' : activeAudience;

  const activateAt = (idx: number): void => {
    const item = DOCK_ITEMS[idx];
    if (item === undefined) {
      return;
    }
    onSelectAudience(item.id);
    btnRefs.current[item.id]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, currentIdx: number): void => {
    const total = DOCK_ITEMS.length;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      activateAt((currentIdx + 1) % total);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      activateAt((currentIdx - 1 + total) % total);
    } else if (event.key === 'Home') {
      event.preventDefault();
      activateAt(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      activateAt(total - 1);
    }
  };

  return (
    <nav
      className="seasats-pill-dock"
      aria-label="Switch active InteractUp showcase mode"
      data-testid="floating-pill-dock"
    >
      <div className="seasats-pill-dock-inner" role="group" aria-label="Workspace mode switcher">
        {DOCK_ITEMS.map((item, idx) => {
          const isActive = item.id === activeDockId;
          return (
            <button
              key={item.id}
              ref={(node) => {
                btnRefs.current[item.id] = node;
              }}
              type="button"
              className={`dock-pill-btn${isActive ? ' dock-pill-btn-active' : ''}`}
              aria-pressed={isActive}
              data-testid={`dock-btn-${item.id}`}
              onClick={() => {
                onSelectAudience(item.id);
              }}
              onKeyDown={(event) => {
                handleKeyDown(event, idx);
              }}
            >
              {isActive && (
                <motion.span
                  className="dock-pill-indicator"
                  aria-hidden="true"
                  {...(reducedMotion ? {} : { layoutId: 'seasats-dock-pill-active' })}
                  transition={
                    reducedMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 360, damping: 30 }
                  }
                />
              )}
              <span className="dock-pill-label">
                <span className="dock-pill-num">{item.index}</span>{' '}
                <span>{item.action}</span>
                <span className="dock-pill-dot" aria-hidden="true">
                  &middot;
                </span>
                <span className="dock-pill-role">{item.role}</span>
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
