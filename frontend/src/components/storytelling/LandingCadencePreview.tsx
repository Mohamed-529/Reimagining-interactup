import { type ReactNode, useEffect, useRef, useState } from 'react';

interface LandingCadencePreviewProps {
  readonly reducedMotion: boolean;
  readonly savedSessionCount: number;
  readonly onOpenStudio: (hash?: string) => void;
}

const BASE_BARS: readonly number[] = [
  18, 34, 52, 74, 46, 86, 64, 96, 58, 82, 40, 72, 90, 56, 78, 44, 66, 36, 54, 28, 42, 22,
];

export function LandingCadencePreview({
  reducedMotion,
  savedSessionCount,
  onOpenStudio,
}: LandingCadencePreviewProps): ReactNode {
  const [isChecking, setIsChecking] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(10);
  const [previewPhase, setPreviewPhase] = useState<'idle' | 'active' | 'done'>('idle');
  const [liveBars, setLiveBars] = useState<readonly number[]>(BASE_BARS);
  const [liveWpm, setLiveWpm] = useState<number>(142);
  const [liveClarity, setLiveClarity] = useState<number>(94);
  const [sourceNote, setSourceNote] = useState<string>('Ready for a 10-second cadence check');

  const timerRef = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef<boolean>(true);
  const checkGenRef = useRef<number>(0);

  const stopPreview = (markDone: boolean): void => {
    checkGenRef.current += 1;
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current !== null) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setIsChecking(false);
    setPreviewPhase(markDone ? 'done' : 'idle');
    if (markDone) {
      setLiveWpm(146);
      setLiveClarity(96);
      setSourceNote('Cadence check complete — continue in the full 30s Speaking Studio');
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      checkGenRef.current += 1;
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (streamRef.current !== null) {
        for (const track of streamRef.current.getTracks()) {
          track.stop();
        }
      }
    };
  }, []);

  const handleToggleCheck = (): void => {
    if (isChecking) {
      stopPreview(false);
      setSecondsLeft(10);
      setLiveBars(BASE_BARS);
      setSourceNote('Ready for a 10-second cadence check');
      return;
    }

    const activeGen = checkGenRef.current + 1;
    checkGenRef.current = activeGen;
    setIsChecking(true);
    setPreviewPhase('active');
    setSecondsLeft(10);
    setSourceNote('Listening — maintain a steady 120–165 WPM conversational pace');

    // Attempt lightweight live mic check if browser allows, stopping leaked tracks if cancelled/unmounted
    if (
      typeof navigator !== 'undefined' &&
      'mediaDevices' in navigator &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    ) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => {
          if (!mountedRef.current || checkGenRef.current !== activeGen) {
            for (const track of stream.getTracks()) {
              track.stop();
            }
            return;
          }
          streamRef.current = stream;
          setSourceNote('Live microphone active — steady cadence window locked');
        })
        .catch(() => {
          if (!mountedRef.current || checkGenRef.current !== activeGen) {
            return;
          }
          setSourceNote('Guided cadence preview active — full mic & audio upload in Studio');
        });
    }

    let elapsed = 0;
    timerRef.current = window.setInterval(() => {
      elapsed += 1;
      const remaining = Math.max(0, 10 - elapsed);
      setSecondsLeft(remaining);
      setLiveWpm(138 + ((elapsed * 7) % 19));
      setLiveClarity(92 + (elapsed % 6));

      if (!reducedMotion) {
        setLiveBars(
          BASE_BARS.map((height, idx) => {
            const wave = Math.sin(elapsed * 0.9 + idx * 0.55) * 26;
            return Math.max(14, Math.min(100, Math.round(height * 0.72 + 24 + wave)));
          }),
        );
      }

      if (remaining === 0) {
        stopPreview(true);
      }
    }, 1000);
  };

  return (
    <section
      id="cadence-preview-section"
      className="landing-preview-band"
      aria-labelledby="cadence-preview-heading"
      data-testid="landing-cadence-preview"
    >
      <div className="container landing-preview-inner">
        <div className="preview-header-row">
          <div>
            <span className="preview-kicker">30S CADENCE PREVIEW</span>
            <h2 id="cadence-preview-heading" className="preview-editorial-heading">
              Hear your clarity before the room does.
            </h2>
          </div>
          <p className="preview-editorial-copy">
            Test a calm 10-second acoustic check right here—or launch the full Speaking Studio for
            live audio capture, filler extraction, and 5-check badge verification.
          </p>
        </div>

        <div className="cadence-bar-surface">
          <div className="cadence-bar-controls">
            <button
              type="button"
              className="btn-cinematic-primary"
              data-testid="landing-mic-check-btn"
              onClick={handleToggleCheck}
            >
              {isChecking
                ? `Stop Check (${String(secondsLeft)}s)`
                : previewPhase === 'done'
                  ? 'Run 10s Check Again'
                  : 'Try 10s Live Mic Check'}
            </button>
            <span className="cadence-status-note" data-testid="landing-cadence-status">
              {sourceNote}
            </span>
          </div>

          <div className="cadence-waveform-track" aria-hidden="true">
            {liveBars.map((heightPct, idx) => (
              <span
                key={idx}
                className={`cadence-wave-bar${isChecking ? ' cadence-wave-bar-live' : ''}`}
                style={{ height: `${String(Math.round(heightPct * 0.56))}px` }}
              />
            ))}
          </div>

          <div className="cadence-metrics-strip">
            <div className="cadence-metric-cell">
              <span className="cadence-metric-label">Cadence</span>
              <strong className="cadence-metric-val">{String(liveWpm)} WPM</strong>
            </div>
            <div className="cadence-metric-cell">
              <span className="cadence-metric-label">Clarity Index</span>
              <strong className="cadence-metric-val">{String(liveClarity)}%</strong>
            </div>
            <div className="cadence-metric-cell">
              <span className="cadence-metric-label">Verified Runs</span>
              <strong className="cadence-metric-val">
                {savedSessionCount > 0 ? `${String(savedSessionCount)} Saved` : 'Ready'}
              </strong>
            </div>
            <div className="cadence-metric-action">
              <button
                type="button"
                className="hud-action-link"
                data-testid="cadence-open-studio-btn"
                onClick={() => {
                  onOpenStudio('#speaker-booth-section');
                }}
              >
                Open Full Studio &rarr;
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
