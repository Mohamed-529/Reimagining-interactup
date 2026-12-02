import { type CSSProperties, type PointerEvent, type ReactNode, useRef } from 'react';

interface SpotlightCardProps {
  readonly children: ReactNode;
  readonly className?: string;
  readonly spotlightColor?: string;
  readonly disabled?: boolean;
  readonly ariaLabel?: string;
  readonly id?: string;
  readonly role?: string;
  readonly ariaLabelledBy?: string;
  readonly testId?: string;
}

/**
 * Adapted from React Bits SpotlightCard (-TS-CSS) + Aceternity spotlight surface.
 * Uses pure GPU-composited radial opacity overlays via CSS custom properties (zero layout thrash).
 */
export function SpotlightCard({
  children,
  className = '',
  spotlightColor = 'rgba(245, 158, 11, 0.14)',
  disabled = false,
  ariaLabel,
  id,
  role,
  ariaLabelledBy,
  testId,
}: SpotlightCardProps): ReactNode {
  const cardRef = useRef<HTMLDivElement>(null);

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    if (disabled || cardRef.current === null) {
      return;
    }
    const rect = cardRef.current.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    cardRef.current.style.setProperty('--spotlight-x', `${x.toFixed(1)}px`);
    cardRef.current.style.setProperty('--spotlight-y', `${y.toFixed(1)}px`);
  };

  const inlineStyle = {
    '--spotlight-color': spotlightColor,
  } as CSSProperties;

  return (
    <div
      ref={cardRef}
      id={id}
      role={role}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-testid={testId}
      className={`spotlight-card${disabled ? ' spotlight-card-static' : ''}${className ? ` ${className}` : ''}`}
      style={inlineStyle}
      onPointerMove={handlePointerMove}
    >
      {children}
    </div>
  );
}
