import { type ReactNode } from 'react';

interface BorderBeamProps {
  readonly active: boolean;
}

/**
 * Adapted from Magic UI BorderBeam (@magicui/border-beam) using pure CSS design tokens.
 * GPU-composited rotation strictly masked to the 1px border perimeter; hidden when motion is disabled.
 */
export function BorderBeam({ active }: BorderBeamProps): ReactNode {
  if (!active) {
    return null;
  }
  return (
    <span className="border-beam-ring" aria-hidden="true">
      <span className="border-beam-spinner" />
    </span>
  );
}
