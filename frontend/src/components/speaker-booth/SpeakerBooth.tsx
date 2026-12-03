import { type ReactNode, useEffect, useRef, useState } from 'react';
import { SPEAKER_BOOTH_TOPICS } from '../../data/circles';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import {
  ApiRequestError,
  mintSpeakerBoothBadge,
  streamSpeakerDiagnostics,
  verifyGrowthPassport,
} from '../../lib/api';
import type {
  SpeakerBoothStreamEvent,
  VerifiedPassportSnapshot,
} from '../../types/passport';
import { SseTelemetryChart } from './SseTelemetryChart';

interface SpeechRecognitionAlternativeLike {
  readonly transcript: string;
}

interface SpeechRecognitionResultLike {
  readonly 0: SpeechRecognitionAlternativeLike | undefined;
}

interface SpeechRecognitionEventLike extends Event {
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: Event) => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

interface SpeakerBoothProps {
  readonly isAuthenticated: boolean;
  readonly studentName: string;
  readonly motionBudget: MotionBudgetState;
  readonly onSessionCompleted: () => Promise<void>;
  readonly onPassportMinted: (snapshot: VerifiedPassportSnapshot) => void;
}

type BoothStatus = 'idle' | 'recording' | 'streaming' | 'analyzed' | 'error';

const STATUS_LABELS: Record<BoothStatus, string> = {
  idle: 'Ready to practice',
  recording: 'Listening to microphone',
  streaming: 'Analyzing speech',
  analyzed: 'Coaching ready',
  error: 'Action required',
};

export function SpeakerBooth({
  isAuthenticated,
  studentName,
  motionBudget,
  onSessionCompleted,
  onPassportMinted,
}: SpeakerBoothProps): ReactNode {
  const [topicIndex, setTopicIndex] = useState<number>(0);
  const [transcript, setTranscript] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [status, setStatus] = useState<BoothStatus>('idle');
  const [statusNote, setStatusNote] = useState<string>(
    'Sign in above, pick a speaking scenario, record live or try a guided practice run.',
  );
  const [streamEvents, setStreamEvents] = useState<readonly SpeakerBoothStreamEvent[]>([]);
  const [latestMetrics, setLatestMetrics] = useState<SpeakerBoothStreamEvent | null>(null);
  const [lastSessionId, setLastSessionId] = useState<string | null>(null);
  const [mintingBadge, setMintingBadge] = useState<boolean>(false);
  const [mintedNotice, setMintedNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const rafIdRef = useRef<number>(0);
  const timerIdRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const currentTopic = SPEAKER_BOOTH_TOPICS[topicIndex] ?? SPEAKER_BOOTH_TOPICS[0];

  const drawWaveformBars = (bars: readonly number[], activeColor: string): void => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    const ctx = canvas.getContext('2d');
    if (ctx === null) {
      return;
    }
    const width = 560;
    const height = 112;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.strokeStyle = 'rgba(60, 75, 102, 0.45)';
    ctx.beginPath();
    ctx.moveTo(16, height - 18);
    ctx.lineTo(width - 16, height - 18);
    ctx.stroke();

    const usableWidth = width - 36;
    const count = Math.max(1, bars.length);
    const step = usableWidth / count;
    const barWidth = Math.max(4, step * 0.56);

    bars.forEach((level, idx) => {
      const clamped = Math.max(0.08, Math.min(1, level));
      const barH = 10 + clamped * (height - 34);
      const x = 18 + idx * step + (step - barWidth) * 0.5;
      const y = height - 18 - barH;
      ctx.fillStyle = idx % 4 === 0 ? activeColor : 'rgba(244, 246, 250, 0.78)';
      ctx.fillRect(x, y, barWidth, barH);
    });
  };

  const stopAudioCapture = (): void => {
    window.cancelAnimationFrame(rafIdRef.current);
    if (timerIdRef.current !== null) {
      window.clearInterval(timerIdRef.current);
      timerIdRef.current = null;
    }
    if (recognitionRef.current !== null) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped SpeechRecognition instance
      }
      recognitionRef.current = null;
    }
    if (mediaStreamRef.current !== null) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current !== null) {
      void audioContextRef.current.close();
      audioContextRef.current = null;
    }
    analyserRef.current = null;
  };

  useEffect(() => {
    const baseline = Array.from({ length: 28 }, (_, idx) => {
      const norm = idx / 27;
      return 0.14 + Math.sin(norm * Math.PI) * 0.18;
    });
    drawWaveformBars(baseline, '#38bdf8');

    return () => {
      stopAudioCapture();
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setLastSessionId(null);
      setMintedNotice(null);
    }
  }, [isAuthenticated]);

  const runSseAnalysis = async (
    topicPrompt: string,
    pitchTranscript: string,
    durationSec: number,
  ): Promise<void> => {
    if (!isAuthenticated) {
      setStatus('error');
      setStatusNote(
        'Sign in or create a free student account at the top to record verified speaking sessions.',
      );
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStatus('streaming');
    setMintedNotice(null);
    setLastSessionId(null);
    setStreamEvents([]);
    setStatusNote('Analyzing pacing, filler words, and clarity in real time...');

    const simulatedBars = Array.from({ length: 28 }, (_, idx) => {
      const norm = idx / 27;
      return 0.25 + Math.sin(norm * Math.PI) * (0.4 + ((idx * 17) % 10) * 0.04);
    });
    drawWaveformBars(simulatedBars, '#f59e0b');

    try {
      const finalEvent = await streamSpeakerDiagnostics(
        {
          topic: topicPrompt,
          transcript: pitchTranscript,
          duration_seconds: Math.max(1.0, Number(durationSec.toFixed(1))),
        },
        (event) => {
          setStreamEvents((prev) => [...prev, event]);
          setLatestMetrics(event);
        },
        controller.signal,
      );

      setLatestMetrics(finalEvent);
      setLastSessionId(finalEvent.session_id ?? null);
      setStatus('analyzed');
      setStatusNote(
        `Analysis complete in ${String(finalEvent.latency_ms)}ms · ${finalEvent.confidence_tier} delivery verified and saved to your session history.`,
      );
      await onSessionCompleted();
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setStatus('error');
      if (error instanceof ApiRequestError && error.status === 401) {
        setStatusNote('Your session expired. Sign in again above to continue practicing.');
      } else {
        setStatusNote(
          'Live coaching service is temporarily offline. Please try again shortly.',
        );
      }
    }
  };

  const handleStartLiveMic = async (): Promise<void> => {
    if (!isAuthenticated) {
      setStatus('error');
      setStatusNote('Sign in or create a student account above before recording a live session.');
      return;
    }

    if (status === 'recording') {
      stopAudioCapture();
      const spoken = transcript.trim();
      const duration = Math.max(2.0, elapsedSeconds);
      if (spoken.length >= 5 && currentTopic !== undefined) {
        await runSseAnalysis(currentTopic.prompt, spoken, duration);
      } else {
        setStatus('idle');
        setStatusNote(
          'Recording stopped. Type or speak at least one sentence, or use Run Guided Practice Demo.',
        );
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const context = new AudioContext();
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      mediaStreamRef.current = stream;
      audioContextRef.current = context;
      analyserRef.current = analyser;

      const win = window as WindowWithSpeechRecognition;
      const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
      if (SpeechCtor !== undefined) {
        const recognition = new SpeechCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = 'en-US';
        recognition.onresult = (event) => {
          const collected: string[] = [];
          for (let i = 0; i < event.results.length; i += 1) {
            const phrase = event.results[i]?.[0]?.transcript;
            if (phrase !== undefined) {
              collected.push(phrase);
            }
          }
          setTranscript(collected.join(' ').trim());
        };
        recognition.onerror = () => {
          // Allow manual transcript fallback cleanly
        };
        recognition.start();
        recognitionRef.current = recognition;
      }

      setStatus('recording');
      setElapsedSeconds(0);
      setStatusNote('Live 30s booth active — speak clearly, then click Stop & Analyze.');

      const startedAt = performance.now();
      timerIdRef.current = window.setInterval(() => {
        const sec = Math.min(30, (performance.now() - startedAt) / 1000);
        setElapsedSeconds(sec);
        if (sec >= 30) {
          stopAudioCapture();
          setStatus('idle');
        }
      }, 120);

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const renderMicLoop = (): void => {
        if (analyserRef.current === null) {
          return;
        }
        analyserRef.current.getByteFrequencyData(bins);
        const normalized = Array.from(bins.slice(0, 28), (value) => value / 255);
        drawWaveformBars(normalized, '#34d399');
        if (motionBudget.shouldAnimate3D) {
          rafIdRef.current = window.requestAnimationFrame(renderMicLoop);
        }
      };
      renderMicLoop();
    } catch {
      setStatus('error');
      setStatusNote(
        'Microphone permission denied or hardware missing. Click Run Guided Practice Demo to test the live flow.',
      );
    }
  };

  const handleSimulatedPitchDemo = async (): Promise<void> => {
    if (currentTopic === undefined) {
      return;
    }
    stopAudioCapture();
    setTranscript(currentTopic.simulatedTranscript);
    setElapsedSeconds(currentTopic.simulatedDurationSeconds);
    await runSseAnalysis(
      currentTopic.prompt,
      currentTopic.simulatedTranscript,
      currentTopic.simulatedDurationSeconds,
    );
  };

  const handleAnalyzeCustomTranscript = async (): Promise<void> => {
    if (currentTopic === undefined) {
      return;
    }
    const clean = transcript.trim();
    if (clean.length < 5) {
      setStatus('error');
      setStatusNote('Enter at least 5 characters in your pitch transcript before analyzing.');
      return;
    }
    const duration = elapsedSeconds > 1 ? elapsedSeconds : 18.0;
    await runSseAnalysis(currentTopic.prompt, clean, duration);
  };

  const handleMintBadge = async (): Promise<void> => {
    if (!isAuthenticated || latestMetrics === null || lastSessionId === null) {
      return;
    }
    setMintingBadge(true);
    setMintedNotice(null);

    const safeAlias = studentName.trim().length >= 2 ? studentName.trim() : 'Student Builder';
    try {
      const issued = await mintSpeakerBoothBadge({ session_id: lastSessionId });
      const verified = await verifyGrowthPassport(issued.public_presentation_token);
      onPassportMinted({ issued, verified, source: 'speaker-booth' });
      setMintedNotice(
        `Verified ${issued.fluency_tier} speaking badge saved directly to ${safeAlias}'s Growth Passport below.`,
      );
    } catch {
      setMintedNotice(
        'Could not save badge right now. Complete a verified speaking session and retry.',
      );
    } finally {
      setMintingBadge(false);
    }
  };

  const handleShuffleTopic = (): void => {
    setTopicIndex((prev) => (prev + 1) % SPEAKER_BOOTH_TOPICS.length);
    setMintedNotice(null);
  };

  const handleSelectScenario = (index: number): void => {
    setTopicIndex(index);
    setMintedNotice(null);
  };

  const remainingSeconds = Math.max(0, 30 - elapsedSeconds);

  return (
    <section
      id="speaker-booth-section"
      className="editorial-section editorial-band-subtle booth-section"
      aria-labelledby="speaker-booth-heading"
    >
      <div className="section-header">
        <div>
          <span className="section-kicker">Practice Studio</span>
          <h2 id="speaker-booth-heading" className="section-title">
            30-Second Speaking Studio
          </h2>
          <p className="section-subtitle">
            Choose a speaking scenario, record with your microphone or run a guided practice
            rehearsal, and save your verified speaking badge straight to your Growth Passport.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          data-testid="shuffle-topic-button"
          onClick={handleShuffleTopic}
        >
          Next Scenario
        </button>
      </div>

      {/* Multi-Scenario Selector (3 Realistic Speaking Scenarios) */}
      <div
        className="booth-scenario-bar"
        role="group"
        aria-label="Choose a speaking practice scenario"
        data-testid="booth-scenario-selector"
      >
        {SPEAKER_BOOTH_TOPICS.map((scenario, idx) => {
          const isSelected = idx === topicIndex;
          return (
            <button
              key={scenario.id}
              type="button"
              className={`scenario-pill${isSelected ? ' scenario-pill-active' : ''}`}
              aria-pressed={isSelected}
              data-testid={`scenario-btn-${scenario.id}`}
              onClick={() => {
                handleSelectScenario(idx);
              }}
            >
              {scenario.label}
            </button>
          );
        })}
      </div>

      {currentTopic !== undefined && (
        <div className="booth-topic-banner" data-testid="booth-topic-banner">
          <span className="badge badge-cyan">{currentTopic.category}</span>
          <p className="booth-topic-text">{currentTopic.prompt}</p>
          <span className="booth-timer" aria-live="off">
            {remainingSeconds.toFixed(1)}s left
          </span>
        </div>
      )}

      <div className="booth-grid">
        <div className="booth-capture-col">
          <div className="booth-waveform-frame">
            <canvas
              ref={canvasRef}
              className="booth-waveform-canvas"
              role="img"
              aria-label="Live voice waveform visualizer"
            />
            <div className="booth-waveform-meta">
              <span>Live Microphone &amp; Studio Preview</span>
              <span>{STATUS_LABELS[status]}</span>
            </div>
          </div>

          <div className="booth-controls">
            <button
              type="button"
              className="btn btn-primary"
              data-testid="simulated-pitch-button"
              disabled={status === 'streaming'}
              onClick={() => {
                void handleSimulatedPitchDemo();
              }}
            >
              {status === 'streaming'
                ? 'Analyzing Delivery...'
                : 'Run Guided Practice Demo'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={status === 'streaming'}
              onClick={() => {
                void handleStartLiveMic();
              }}
            >
              {status === 'recording' ? 'Stop & Analyze Mic' : 'Start Live 30s Mic'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              disabled={status === 'streaming' || transcript.trim().length < 5}
              onClick={() => {
                void handleAnalyzeCustomTranscript();
              }}
            >
              Analyze Transcript
            </button>
          </div>

          <div className="booth-transcript-field">
            <label htmlFor="booth-transcript-input" className="metric-label">
              Your Spoken or Editable Transcript
            </label>
            <textarea
              id="booth-transcript-input"
              className="booth-textarea"
              rows={4}
              value={transcript}
              placeholder="Choose a scenario and click 'Run Guided Practice Demo', or speak / type your pitch here..."
              onChange={(event) => {
                setTranscript(event.target.value);
              }}
            />
          </div>

          <p className="status-banner" role="status" data-testid="booth-status-note">
            {statusNote}
          </p>
        </div>

        {/* Live Coaching Feedback Panel */}
        <aside className="booth-hud-col" aria-label="Live speaking coaching feedback">
          <div className="booth-hud-header">
            <h3 className="claim-card-title">Live Coaching Feedback</h3>
            <span className="badge badge-verified" data-testid="booth-tier-badge">
              {latestMetrics !== null ? latestMetrics.confidence_tier : 'Standby'}
            </span>
          </div>

          <div className="booth-kpi-grid">
            <div className="booth-kpi-cell">
              <span className="metric-label">Speaking Pace</span>
              <span className="metric-value" data-testid="booth-wpm-value">
                {latestMetrics !== null ? `${String(latestMetrics.wpm)} WPM` : '—'}
              </span>
            </div>
            <div className="booth-kpi-cell">
              <span className="metric-label">Clarity Score</span>
              <span className="metric-value" data-testid="booth-clarity-value">
                {latestMetrics !== null ? `${String(latestMetrics.clarity_score)}%` : '—'}
              </span>
            </div>
            <div className="booth-kpi-cell">
              <span className="metric-label">Confidence</span>
              <span className="metric-value" data-testid="booth-confidence-value">
                {latestMetrics !== null ? `${String(latestMetrics.confidence_score)}/100` : '—'}
              </span>
            </div>
            <div className="booth-kpi-cell">
              <span className="metric-label">Response Time</span>
              <span className="metric-value" data-testid="booth-latency-value">
                {latestMetrics !== null ? `${String(latestMetrics.latency_ms)} ms` : '—'}
              </span>
            </div>
          </div>

          <SseTelemetryChart
            events={streamEvents}
            reducedMotion={motionBudget.reducedMotion}
          />

          <div className="booth-detail-row">
            <span className="metric-label">Filler Words Caught</span>
            <div className="booth-filler-chips" data-testid="booth-fillers-list">
              {latestMetrics === null ? (
                <span className="booth-muted-hint">Run a scenario to detect filler words</span>
              ) : latestMetrics.filler_words.length === 0 ? (
                <span className="badge badge-verified">0 Fillers Detected</span>
              ) : (
                latestMetrics.filler_words.map((word, idx) => (
                  <span key={`${word}-${String(idx)}`} className="badge badge-redacted">
                    &ldquo;{word}&rdquo;
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="booth-detail-row">
            <span className="metric-label">Actionable Coach Tip</span>
            <p className="booth-coach-tip" data-testid="booth-coach-tip">
              {latestMetrics !== null
                ? latestMetrics.actionable_coach_tip
                : 'Complete a speaking run to receive tailored pacing and clarity feedback.'}
            </p>
          </div>

          {streamEvents.length > 0 && (
            <div className="booth-detail-row" data-testid="booth-sse-log">
              <span className="metric-label">
                Live Checkpoints ({String(streamEvents.length)})
              </span>
              <ul className="booth-sse-list">
                {streamEvents.map((ev) => {
                  const stageName =
                    ev.event_type === 'final_summary'
                      ? 'Final summary'
                      : ev.chunk_index === 1
                        ? 'Opening'
                        : 'Midpoint';
                  return (
                    <li key={`${ev.event_type}-${String(ev.chunk_index)}`}>
                      <strong>{stageName}</strong> &middot; {String(ev.wpm)} WPM &middot;{' '}
                      {String(ev.clarity_score)}% clarity
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="booth-mint-row">
            <button
              type="button"
              className="btn btn-primary"
              data-testid="mint-badge-button"
              disabled={!isAuthenticated || lastSessionId === null || mintingBadge}
              onClick={() => {
                void handleMintBadge();
              }}
            >
              {mintingBadge
                ? 'Saving Verified Badge...'
                : 'Save Badge to Growth Passport'}
            </button>
          </div>

          {mintedNotice !== null && (
            <p className="status-banner" role="status" data-testid="booth-minted-notice">
              {mintedNotice}
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}
