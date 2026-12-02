import { type ReactNode, useEffect, useRef, useState } from 'react';
import { INTERACTUP_CIRCLES, SPEAKER_BOOTH_TOPICS } from '../../data/circles';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import {
  mintSpeakerBoothBadge,
  streamSpeakerDiagnostics,
  verifyGrowthPassport,
} from '../../lib/api';
import type {
  CircleId,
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
  readonly studentId: string;
  readonly motionBudget: MotionBudgetState;
  readonly joinedCircles: readonly CircleId[];
  readonly onPassportMinted: (snapshot: VerifiedPassportSnapshot) => void;
}

type BoothStatus = 'idle' | 'recording' | 'streaming' | 'analyzed' | 'error';

export function SpeakerBooth({
  studentId,
  motionBudget,
  joinedCircles,
  onPassportMinted,
}: SpeakerBoothProps): ReactNode {
  const [topicIndex, setTopicIndex] = useState<number>(0);
  const [transcript, setTranscript] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [status, setStatus] = useState<BoothStatus>('idle');
  const [statusNote, setStatusNote] = useState<string>(
    'Record live with your microphone or run a 1-click Simulated Pitch Demo for instant <250ms SSE diagnostics.',
  );
  const [streamEvents, setStreamEvents] = useState<readonly SpeakerBoothStreamEvent[]>([]);
  const [latestMetrics, setLatestMetrics] = useState<SpeakerBoothStreamEvent | null>(null);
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

  const runSseAnalysis = async (
    topicPrompt: string,
    pitchTranscript: string,
    durationSec: number,
  ): Promise<void> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStatus('streaming');
    setMintedNotice(null);
    setStreamEvents([]);
    setStatusNote('Streaming live Server-Sent Events diagnostics from FastAPI...');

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
          student_id: studentId,
          display_alias: 'Ananya K.',
        },
        (event) => {
          setStreamEvents((prev) => [...prev, event]);
          setLatestMetrics(event);
        },
        controller.signal,
      );

      setLatestMetrics(finalEvent);
      setStatus('analyzed');
      setStatusNote(
        `SSE stream complete in ${String(finalEvent.latency_ms)}ms · ${finalEvent.confidence_tier} tier ready to mint.`,
      );
    } catch {
      if (controller.signal.aborted) {
        return;
      }
      setStatus('error');
      setStatusNote(
        'Could not reach FastAPI SSE stream (/api/v1/speaker-booth/analyze-stream). Ensure uvicorn is running on :8000.',
      );
    }
  };

  const handleStartLiveMic = async (): Promise<void> => {
    if (status === 'recording') {
      stopAudioCapture();
      const spoken = transcript.trim();
      const duration = Math.max(2.0, elapsedSeconds);
      if (spoken.length >= 5 && currentTopic !== undefined) {
        await runSseAnalysis(currentTopic.prompt, spoken, duration);
      } else {
        setStatus('idle');
        setStatusNote(
          'Recording stopped. Type or speak at least one sentence, or use Run Simulated Pitch Demo.',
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

      // Optional Web Speech API transcript capture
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
        'Microphone permission denied or hardware missing. Click Run Simulated Pitch Demo to test the full SSE flow.',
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
    if (latestMetrics === null) {
      return;
    }
    setMintingBadge(true);
    setMintedNotice(null);

    const badgeNames = joinedCircles.map((circleId) => INTERACTUP_CIRCLES[circleId].badgeLabel);
    try {
      const issued = await mintSpeakerBoothBadge({
        student_id: studentId,
        display_alias: 'Ananya K.',
        fluency_tier: latestMetrics.confidence_tier,
        clarity_score: latestMetrics.clarity_score,
        confidence_score: latestMetrics.confidence_score,
        wpm: latestMetrics.wpm,
        streak_count: 43,
        appreciation_points: 1340,
        circle_badges: badgeNames.length > 0 ? badgeNames : ['Fluency Debates'],
      });
      const verified = await verifyGrowthPassport(issued.public_presentation_token);
      onPassportMinted({ issued, verified, source: 'speaker-booth' });
      setMintedNotice(
        `Minted & ES256-verified ${latestMetrics.confidence_tier} Speaker Booth badge directly into your Growth Passport below.`,
      );
    } catch {
      setMintedNotice(
        'Failed to mint Speaker Booth badge. Ensure FastAPI is running on :8000.',
      );
    } finally {
      setMintingBadge(false);
    }
  };

  const handleShuffleTopic = (): void => {
    setTopicIndex((prev) => (prev + 1) % SPEAKER_BOOTH_TOPICS.length);
    setMintedNotice(null);
  };

  const remainingSeconds = Math.max(0, 30 - elapsedSeconds);

  return (
    <section
      id="speaker-booth-section"
      className="panel booth-section"
      aria-labelledby="speaker-booth-heading"
    >
      <div className="section-header">
        <div>
          <span className="eyebrow">
            LIVE 30S AI SPEAKER BOOTH &bull; FASTAPI SSE + WEB AUDIO API
          </span>
          <h2 id="speaker-booth-heading" className="section-title">
            30-Second Impromptu Speaker Booth
          </h2>
          <p className="section-subtitle">
            Generate a spontaneous Gen-Z or startup pitch topic, stream live WPM &amp; filler-word
            diagnostics in &lt;250ms over Server-Sent Events, and mint your verified badge into your
            SD-JWT Growth Passport.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          data-testid="shuffle-topic-button"
          onClick={handleShuffleTopic}
        >
          Shuffle Topic
        </button>
      </div>

      {currentTopic !== undefined && (
        <div className="booth-topic-banner" data-testid="booth-topic-banner">
          <span className="badge badge-cyan">{currentTopic.category}</span>
          <p className="booth-topic-text">{currentTopic.prompt}</p>
          <span className="booth-timer" aria-live="off">
            {remainingSeconds.toFixed(1)}s LEFT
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
              aria-label="Live Web Audio frequency spectrum visualizer"
            />
            <div className="booth-waveform-meta">
              <span>AUDIO: WEB AUDIO ANALYSERNODE</span>
              <span>STATE: {status.toUpperCase()}</span>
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
                ? 'Streaming SSE Diagnostics...'
                : 'Run Simulated Pitch Demo'}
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
              LIVE / EDITABLE PITCH TRANSCRIPT
            </label>
            <textarea
              id="booth-transcript-input"
              className="booth-textarea"
              rows={4}
              value={transcript}
              placeholder="Click 'Run Simulated Pitch Demo' for an instant 30s test, or speak / type your pitch here..."
              onChange={(event) => {
                setTranscript(event.target.value);
              }}
            />
          </div>

          <p className="status-banner" role="status" data-testid="booth-status-note">
            {statusNote}
          </p>
        </div>

        {/* Live FastAPI SSE Diagnostic HUD */}
        <aside className="booth-hud-col" aria-label="Live SSE speech diagnostic HUD">
          <div className="booth-hud-header">
            <h3 className="claim-card-title">Live FastAPI SSE Diagnostic HUD</h3>
            <span className="badge badge-verified" data-testid="booth-tier-badge">
              {latestMetrics !== null ? latestMetrics.confidence_tier.toUpperCase() : 'STANDBY'}
            </span>
          </div>

          <div className="booth-kpi-grid">
            <div className="metric-card">
              <span className="metric-label">WPM Pace</span>
              <span className="metric-value" data-testid="booth-wpm-value">
                {latestMetrics !== null ? `${String(latestMetrics.wpm)} WPM` : '—'}
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">Clarity Score</span>
              <span className="metric-value" data-testid="booth-clarity-value">
                {latestMetrics !== null ? `${String(latestMetrics.clarity_score)}%` : '—'}
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">Confidence</span>
              <span className="metric-value" data-testid="booth-confidence-value">
                {latestMetrics !== null ? `${String(latestMetrics.confidence_score)}/100` : '—'}
              </span>
            </div>
            <div className="metric-card">
              <span className="metric-label">SSE Latency</span>
              <span className="metric-value" data-testid="booth-latency-value">
                {latestMetrics !== null ? `${String(latestMetrics.latency_ms)} ms` : '—'}
              </span>
            </div>
          </div>

          <SseTelemetryChart
            events={streamEvents}
            reducedMotion={motionBudget.reducedMotion}
          />

          <div className="booth-fillers-box">
            <span className="metric-label">DETECTED FILLER WORDS</span>
            <div className="booth-filler-chips" data-testid="booth-fillers-list">
              {latestMetrics === null ? (
                <span className="story-diagnostic-tag">Run a pitch to detect fillers</span>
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

          <div className="booth-coach-box">
            <span className="metric-label">ACTIONABLE COACH TIP</span>
            <p className="booth-coach-tip" data-testid="booth-coach-tip">
              {latestMetrics !== null
                ? latestMetrics.actionable_coach_tip
                : 'Awaiting SSE stream analysis to surface pacing and clarity guidance.'}
            </p>
          </div>

          {streamEvents.length > 0 && (
            <div className="booth-sse-log" data-testid="booth-sse-log">
              <span className="metric-label">
                SSE FRAMES RECEIVED ({String(streamEvents.length)})
              </span>
              <ul className="booth-sse-list">
                {streamEvents.map((ev) => (
                  <li key={`${ev.event_type}-${String(ev.chunk_index)}`}>
                    <code>{ev.event_type}</code> · chunk {String(ev.chunk_index)}/
                    {String(ev.total_chunks)} · {String(ev.wpm)} WPM · {String(ev.latency_ms)}ms
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="booth-mint-row">
            <button
              type="button"
              className="btn btn-primary"
              data-testid="mint-badge-button"
              disabled={latestMetrics === null || mintingBadge}
              onClick={() => {
                void handleMintBadge();
              }}
            >
              {mintingBadge
                ? 'Minting ES256 SD-JWT Badge...'
                : 'Mint Badge to Growth Passport'}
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
