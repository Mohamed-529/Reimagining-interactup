import { type ReactNode, useEffect, useState } from 'react';

interface DecryptedTextProps {
  readonly text: string;
  readonly triggerKey: string;
  readonly reducedMotion: boolean;
  readonly className?: string;
  readonly testId?: string;
}

const HEX_ALPHABET = '0123456789ABCDEFabcdef';

/**
 * Adapted from React Bits DecryptedText (-TS-CSS).
 * Briefly scrambles cryptographic hex glyphs into the verified claim on state transition,
 * while keeping screen readers & automated tests locked to the clean semantic value via .sr-only.
 */
export function DecryptedText({
  text,
  triggerKey,
  reducedMotion,
  className = '',
  testId,
}: DecryptedTextProps): ReactNode {
  const [rendered, setRendered] = useState<string>(text);

  useEffect(() => {
    if (reducedMotion || text.length === 0) {
      setRendered(text);
      return;
    }

    let step = 0;
    const totalSteps = 8;
    const chars = Array.from(text);

    const intervalId = window.setInterval(() => {
      step += 1;
      const lockedCount = Math.floor((step / totalSteps) * chars.length);
      const next = chars
        .map((ch, idx) => {
          if (idx < lockedCount || ch === ' ') {
            return ch;
          }
          const pick = (idx * 7 + step * 5) % HEX_ALPHABET.length;
          return HEX_ALPHABET[pick] ?? ch;
        })
        .join('');

      setRendered(next);
      if (step >= totalSteps) {
        window.clearInterval(intervalId);
        setRendered(text);
      }
    }, 28);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [text, triggerKey, reducedMotion]);

  return (
    <span className={className} data-testid={testId}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{reducedMotion ? text : rendered}</span>
    </span>
  );
}
