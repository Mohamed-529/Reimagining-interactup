import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { SPEAKER_BOOTH_TOPICS } from '../../data/circles';
import type { MotionBudgetState } from '../../hooks/useBatteryAdaptiveMotion';
import {
  ApiRequestError,
  mintSpeakerBoothBadge,
  streamSpeakerDiagnostics,
  uploadAudioSpeakerSession,
  verifyGrowthPassport,
} from '../../lib/api';
import type {
  EvidenceCheckResponse,
  SpeakerBoothStreamEvent,
  SpeakerSessionDetailResponse,
  StudentAchievementsResponse,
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
  readonly isSignedIn?: boolean;
  readonly onRequireAuth?: (mode: 'register' | 'login', message?: string) => void;
  readonly studentName: string;
  readonly motionBudget: MotionBudgetState;
  readonly savedSessions: readonly SpeakerSessionDetailResponse[];
  readonly achievements: StudentAchievementsResponse | null;
  readonly onSessionCompleted: (markPassportDirty?: boolean) => Promise<void>;
  readonly onPassportMinted: (snapshot: VerifiedPassportSnapshot) => void;
}

type BoothStatus = 'idle' | 'recording' | 'streaming' | 'analyzed' | 'error';

const STATUS_LABELS: Record<BoothStatus, string> = {
  idle: 'Ready to practice',
  recording: 'Recording live audio',
  streaming: 'Analyzing speech & evidence',
  analyzed: 'Coaching & evidence ready',
  error: 'Action required',
};

function selectSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') {
    return undefined;
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime));
}

function resolveRecordingFilename(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized.includes('mp4') || normalized.includes('m4a')) {
    return 'live-recording.mp4';
  }
  if (normalized.includes('ogg')) {
    return 'live-recording.ogg';
  }
  if (normalized.includes('wav')) {
    return 'live-recording.wav';
  }
  return 'live-recording.webm';
}

async function resolveUploadedAudioDuration(file: File): Promise<number> {
  if (typeof window === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return 18.0;
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const duration = await new Promise<number | null>((resolve) => {
      const audio = new Audio();
      const timeout = window.setTimeout(() => {
        resolve(null);
      }, 900);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve(Number.isFinite(audio.duration) && audio.duration > 0.5 ? audio.duration : null);
      };
      audio.onerror = () => {
        window.clearTimeout(timeout);
        resolve(null);
      };
      audio.src = objectUrl;
    });
    if (duration !== null && duration >= 5.0) {
      return Math.min(120.0, Number(duration.toFixed(1)));
    }
    return 18.0;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function SpeakerBooth({
  isAuthenticated,
  isSignedIn = false,
  onRequireAuth,
  studentName,
  motionBudget,
  savedSessions,
  achievements,
  onSessionCompleted,
  onPassportMinted,
}: SpeakerBoothProps) {
  const [topicIndex, setTopicIndex] = useState<number>(0);
  const [transcript, setTranscript] = useState<string>('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [status, setStatus] = useState<BoothStatus>('idle');
  const [statusNote, setStatusNote] = useState<string>(
    'Sign in above, pick a speaking scenario, record live audio, upload an audio clip, or run a guided rehearsal.',
  );
  const [streamEvents, setStreamEvents] = useState<readonly SpeakerBoothStreamEvent[]>([]);
  const [latestMetrics, setLatestMetrics] = useState<SpeakerBoothStreamEvent | null>(null);
  const [lastSessionId, setLastSessionId] = useState<string | null>(null);
  const [lastQualifiesForPassport, setLastQualifiesForPassport] = useState<boolean>(false);
  const [lastEvidenceStatus, setLastEvidenceStatus] = useState<
    'verified' | 'needs_practice' | null
  >(null);
  const [lastEvidenceChecks, setLastEvidenceChecks] = useState<readonly EvidenceCheckResponse[]>(
    [],
  );
  const [lastStrengths, setLastStrengths] = useState<readonly string[]>([]);
  const [lastImprovements, setLastImprovements] = useState<readonly string[]>([]);
  const [lastNewlyEarned, setLastNewlyEarned] = useState<readonly string[]>([]);
  const [lastAudioVerified, setLastAudioVerified] = useState<boolean>(false);
  const [mintingBadge, setMintingBadge] = useState<boolean>(false);
  const [mintedNotice, setMintedNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const rafIdRef = useRef<number>(0);
  const timerIdRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef<boolean>(true);
  const captureGenRef = useRef<number>(0);
  const transcriptRef = useRef<string>(transcript);
  const elapsedSecondsRef = useRef<number>(elapsedSeconds);
  const finalizeMicRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const currentTopic = SPEAKER_BOOTH_TOPICS[topicIndex] ?? SPEAKER_BOOTH_TOPICS[0];

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    elapsedSecondsRef.current = elapsedSeconds;
  }, [elapsedSeconds]);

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

    ctx.strokeStyle = 'rgba(23, 22, 29, 0.16)';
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
      ctx.fillStyle = idx % 4 === 0 ? activeColor : 'rgba(23, 22, 29, 0.24)';
      ctx.fillRect(x, y, barWidth, barH);
    });
  };

  const stopAudioCapture = async (): Promise<Blob | null> => {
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

    let capturedBlob: Blob | null = null;
    const recorder = mediaRecorderRef.current;
    mediaRecorderRef.current = null;
    if (recorder !== null && recorder.state !== 'inactive') {
      capturedBlob = await new Promise<Blob | null>((resolve) => {
        const mimeType = recorder.mimeType || 'audio/webm';
        recorder.onstop = () => {
          const chunks = recordedChunksRef.current;
          recordedChunksRef.current = [];
          resolve(chunks.length > 0 ? new Blob(chunks, { type: mimeType }) : null);
        };
        try {
          recorder.stop();
        } catch {
          resolve(null);
        }
      });
    } else {
      recordedChunksRef.current = [];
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
    return capturedBlob;
  };

  const drawIdleWaveform = (): void => {
    const baseline = Array.from({ length: 28 }, (_, idx) => {
      const norm = idx / 27;
      return 0.14 + Math.sin(norm * Math.PI) * 0.18;
    });
    drawWaveformBars(baseline, '#6033de');
  };

  useEffect(() => {
    mountedRef.current = true;
    drawIdleWaveform();

    return () => {
      mountedRef.current = false;
      captureGenRef.current += 1;
      void stopAudioCapture();
      abortControllerRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      captureGenRef.current += 1;
      void stopAudioCapture();
      abortControllerRef.current?.abort();
      setTranscript('');
      setElapsedSeconds(0);
      setStreamEvents([]);
      setLatestMetrics(null);
      setStatus('idle');
      setStatusNote(
        'Sign in above, pick a speaking scenario, record live audio, upload an audio clip, or run a guided rehearsal.',
      );
      setLastSessionId(null);
      setLastQualifiesForPassport(false);
      setLastEvidenceStatus(null);
      setLastEvidenceChecks([]);
      setLastStrengths([]);
      setLastImprovements([]);
      setLastNewlyEarned([]);
      setLastAudioVerified(false);
      setMintedNotice(null);
    }
  }, [isAuthenticated]);

  const applySessionDetailToHud = (detail: SpeakerSessionDetailResponse): void => {
    const syntheticEvent: SpeakerBoothStreamEvent = {
      event_type: 'final_summary',
      chunk_index: 1,
      total_chunks: 1,
      wpm: detail.wpm,
      filler_words: [...detail.filler_words],
      filler_count: detail.filler_count,
      clarity_score: detail.clarity_score,
      confidence_score: detail.confidence_score,
      confidence_tier: detail.confidence_tier,
      actionable_coach_tip: detail.actionable_coach_tip,
      latency_ms: detail.latency_ms,
      session_id: detail.session_id,
      pacing_score: detail.pacing_score,
      structure_score: detail.structure_score,
      vocabulary_diversity: detail.vocabulary_diversity,
      evidence_status: detail.evidence_status,
      qualifies_for_passport: detail.qualifies_for_passport,
      evidence_checks: detail.evidence_checks,
      feedback_strengths: detail.feedback_strengths,
      feedback_improvements: detail.feedback_improvements,
      newly_earned_achievements: detail.newly_earned_achievements,
    };
    setTranscript(detail.transcript);
    setStreamEvents([syntheticEvent]);
    setLatestMetrics(syntheticEvent);
    setLastSessionId(detail.session_id);
    setLastEvidenceStatus(detail.evidence_status);
    setLastQualifiesForPassport(detail.qualifies_for_passport);
    setLastEvidenceChecks(detail.evidence_checks);
    setLastStrengths(detail.feedback_strengths);
    setLastImprovements(detail.feedback_improvements);
    setLastNewlyEarned(detail.newly_earned_achievements);
    setLastAudioVerified(detail.audio_sha256 !== null);
    setStatus('analyzed');

    if (detail.qualifies_for_passport) {
      setStatusNote(
        `Audio session verified (${detail.confidence_tier} · ${String(detail.clarity_score)}% clarity). Ready to save to your Growth Passport.`,
      );
    } else {
      setStatusNote(
        'Audio session saved as Needs Practice. Pass all 5 evidence checks below to unlock passport badges.',
      );
    }
  };

  const ensureStudentAuth = (promptMessage: string): boolean => {
    if (isAuthenticated) {
      return true;
    }
    if (!isSignedIn && onRequireAuth !== undefined) {
      setStatus('idle');
      setStatusNote(promptMessage);
      onRequireAuth('register', promptMessage);
      return false;
    }
    setStatus('error');
    setStatusNote(
      isSignedIn
        ? 'Speaking Studio sessions require a student account. Sign out above to switch to a student profile.'
        : promptMessage,
    );
    return false;
  };

  const submitAudioUpload = async (
    audioBlob: Blob,
    filename: string,
    durationSec: number,
    fallbackText?: string,
  ): Promise<void> => {
    if (
      !ensureStudentAuth('Create a free student account or sign in to upload and analyze audio.') ||
      currentTopic === undefined
    ) {
      return;
    }

    setStatus('streaming');
    setMintedNotice(null);
    setLastSessionId(null);
    setLastQualifiesForPassport(false);
    setStatusNote('Verifying audio integrity, transcribing speech, and running evidence checks...');

    const simulatedBars = Array.from({ length: 28 }, (_, idx) => {
      const norm = idx / 27;
      return 0.28 + Math.sin(norm * Math.PI) * 0.55;
    });
    drawWaveformBars(simulatedBars, '#0b6e4f');

    try {
      const detail = await uploadAudioSpeakerSession({
        audio: audioBlob,
        filename,
        topic: currentTopic.prompt,
        durationSeconds: durationSec,
        ...(fallbackText !== undefined && fallbackText.trim().length > 0
          ? { fallbackTranscript: fallbackText.trim() }
          : {}),
      });
      applySessionDetailToHud(detail);
      await onSessionCompleted();
    } catch (error) {
      setStatus('error');
      if (error instanceof ApiRequestError) {
        setStatusNote(error.detail);
      } else {
        setStatusNote('Could not process audio upload right now. Please try again.');
      }
    }
  };

  const runSseAnalysis = async (
    topicPrompt: string,
    pitchTranscript: string,
    durationSec: number,
  ): Promise<void> => {
    if (
      !ensureStudentAuth(
        'Create a free student account or sign in to analyze speaking sessions and save progress.',
      )
    ) {
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setStatus('streaming');
    setMintedNotice(null);
    setLastSessionId(null);
    setLastQualifiesForPassport(false);
    setLastEvidenceStatus(null);
    setLastEvidenceChecks([]);
    setLastNewlyEarned([]);
    setLastAudioVerified(false);
    setStreamEvents([]);
    setStatusNote('Analyzing pacing, filler words, structure, and evidence checks in real time...');

    const simulatedBars = Array.from({ length: 28 }, (_, idx) => {
      const norm = idx / 27;
      return 0.25 + Math.sin(norm * Math.PI) * (0.4 + ((idx * 17) % 10) * 0.04);
    });
    drawWaveformBars(simulatedBars, '#6033de');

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
      setLastEvidenceStatus(finalEvent.evidence_status ?? null);
      setLastQualifiesForPassport(finalEvent.qualifies_for_passport === true);
      setLastEvidenceChecks(finalEvent.evidence_checks ?? []);
      setLastStrengths(finalEvent.feedback_strengths ?? []);
      setLastImprovements(finalEvent.feedback_improvements ?? []);
      setLastNewlyEarned(finalEvent.newly_earned_achievements ?? []);
      setStatus('analyzed');

      setStatusNote(coachingResult(finalEvent));
      await onSessionCompleted();
    } catch (error) {
      if (controller.signal.aborted) {
        return;
      }
      setStatus('error');
      if (error instanceof ApiRequestError) {
        if (error.status === 401) {
          setStatusNote('Your session expired. Sign in again above to continue practicing.');
        } else {
          setStatusNote(error.detail);
        }
      } else {
        setStatusNote('Live coaching service is temporarily offline. Please try again shortly.');
      }
    }
  };

  const finalizeAndAnalyzeLiveMic = async (): Promise<void> => {
    const generation = captureGenRef.current;
    const capturedAudio = await stopAudioCapture();
    if (!mountedRef.current || generation !== captureGenRef.current) {
      return;
    }
    const spoken = transcriptRef.current.trim();
    const duration = Math.max(2.0, elapsedSecondsRef.current);
    if (capturedAudio !== null && capturedAudio.size > 0) {
      const filename = resolveRecordingFilename(capturedAudio.type);
      await submitAudioUpload(capturedAudio, filename, duration, spoken);
    } else if (spoken.length >= 5 && currentTopic !== undefined) {
      await runSseAnalysis(currentTopic.prompt, spoken, duration);
    } else {
      setStatus('idle');
      setStatusNote(
        'Recording stopped. Speak at least one full sentence, upload an audio clip, or use Run Guided Practice Demo.',
      );
    }
  };

  finalizeMicRef.current = finalizeAndAnalyzeLiveMic;

  const startRecognition = (activeGen: number): void => {
    const win = window as WindowWithSpeechRecognition;
    const SpeechCtor = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (SpeechCtor !== undefined) {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = 'en-US';
      recognition.onresult = (event) => {
        if (captureGenRef.current !== activeGen) return;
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
        // Allow audio-first upload or manual transcript fallback cleanly
      };
      recognition.start();
      recognitionRef.current = recognition;
    }
  };

  const handleStartLiveMic = async (): Promise<void> => {
    if (
      !ensureStudentAuth(
        'Create a free student account or sign in before recording a live 30-second microphone session.',
      )
    ) {
      return;
    }

    if (status === 'recording') {
      await finalizeAndAnalyzeLiveMic();
      return;
    }

    const activeGen = captureGenRef.current + 1;
    captureGenRef.current = activeGen;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || captureGenRef.current !== activeGen) {
        stream.getTracks().forEach((track) => {
          track.stop();
        });
        return;
      }

      // Register resources immediately so setup failures use the same cleanup as a normal stop.
      mediaStreamRef.current = stream;
      const context = new AudioContext();
      audioContextRef.current = context;
      const source = context.createMediaStreamSource(stream);
      const analyser = context.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      analyserRef.current = analyser;
      recordedChunksRef.current = [];

      // Real browser MediaRecorder audio capture
      if (typeof MediaRecorder !== 'undefined') {
        const mime = selectSupportedAudioMime();
        const recorder =
          mime !== undefined
            ? new MediaRecorder(stream, { mimeType: mime })
            : new MediaRecorder(stream);
        recorder.ondataavailable = (event: BlobEvent) => {
          if (event.data.size > 0) {
            recordedChunksRef.current.push(event.data);
          }
        };
        recorder.start(250);
        mediaRecorderRef.current = recorder;
      }

      startRecognition(activeGen);

      setStatus('recording');
      setElapsedSeconds(0);
      elapsedSecondsRef.current = 0;
      setStatusNote(
        'Recording live audio — speak clearly for at least 5 seconds, then click Stop & Analyze Mic.',
      );

      const startedAt = performance.now();
      timerIdRef.current = window.setInterval(() => {
        const sec = Math.min(30, (performance.now() - startedAt) / 1000);
        elapsedSecondsRef.current = sec;
        setElapsedSeconds(sec);
        if (sec >= 30) {
          void finalizeMicRef.current();
        }
      }, 120);

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const renderMicLoop = (): void => {
        if (analyserRef.current === null) {
          return;
        }
        analyserRef.current.getByteFrequencyData(bins);
        const normalized = Array.from(bins.slice(0, 28), (value) => value / 255);
        drawWaveformBars(normalized, '#0b6e4f');
        if (motionBudget.shouldAnimate3D) {
          rafIdRef.current = window.requestAnimationFrame(renderMicLoop);
        }
      };
      renderMicLoop();
    } catch {
      if (captureGenRef.current !== activeGen) return;
      await stopAudioCapture();
      if (mountedRef.current && captureGenRef.current === activeGen) {
        setStatus('error');
        setStatusNote(
          'Microphone permission denied or hardware missing. Upload an audio clip or click Run Guided Practice Demo.',
        );
      }
    }
  };

  const handleUploadButtonClick = (): void => {
    if (status === 'streaming') {
      return;
    }
    if (
      !ensureStudentAuth(
        'Create a free student account or sign in to upload and analyze an audio clip.',
      )
    ) {
      return;
    }
    audioInputRef.current?.click();
  };

  const handleAudioFileSelected = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file === undefined) {
      return;
    }
    const generation = ++captureGenRef.current;
    // Metadata can finish after a scenario switch, another capture, or sign-out.
    const companionText = transcript.trim().length >= 5 ? transcript.trim() : undefined;
    void (async () => {
      await stopAudioCapture();
      if (generation !== captureGenRef.current) return;
      const duration = await resolveUploadedAudioDuration(file);
      if (!mountedRef.current || generation !== captureGenRef.current) return;
      setElapsedSeconds(duration);
      await submitAudioUpload(file, file.name, duration, companionText);
    })();
  };

  const handleSimulatedPitchDemo = async (): Promise<void> => {
    if (currentTopic === undefined) {
      return;
    }
    const generation = ++captureGenRef.current;
    await stopAudioCapture();
    if (generation !== captureGenRef.current) return;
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
    const generation = ++captureGenRef.current;
    await stopAudioCapture();
    if (generation !== captureGenRef.current) return;
    const clean = transcript.trim();
    if (clean.length < 5) {
      setStatus('error');
      setStatusNote('Enter at least 5 characters in your pitch transcript before analyzing.');
      return;
    }
    const duration = elapsedSeconds >= 5 ? elapsedSeconds : 18.0;
    await runSseAnalysis(currentTopic.prompt, clean, duration);
  };

  const handleMintBadge = async (): Promise<void> => {
    if (!isAuthenticated || !lastQualifiesForPassport || lastSessionId === null) {
      return;
    }
    setMintingBadge(true);
    setMintedNotice(null);

    const safeAlias = studentName.trim().length >= 2 ? studentName.trim() : 'Student Builder';
    try {
      const issued = await mintSpeakerBoothBadge({ session_id: lastSessionId });
      const verified = await verifyGrowthPassport(issued.public_presentation_token);
      onPassportMinted({ issued, verified, source: 'speaker-booth' });
      await onSessionCompleted(false);
      setMintedNotice(
        `Verified ${issued.fluency_tier} speaking badge saved directly to ${safeAlias}'s Growth Passport below.`,
      );
    } catch (error) {
      setMintedNotice(
        error instanceof ApiRequestError
          ? error.detail
          : 'Could not save badge right now. Complete a verified speaking session and retry.',
      );
    } finally {
      setMintingBadge(false);
    }
  };

  const resetScenarioState = (nextIndex: number): void => {
    captureGenRef.current += 1;
    void stopAudioCapture();
    abortControllerRef.current?.abort();
    setTopicIndex(nextIndex);
    setTranscript('');
    setElapsedSeconds(0);
    setStatus('idle');
    setStreamEvents([]);
    setLatestMetrics(null);
    setLastSessionId(null);
    setLastQualifiesForPassport(false);
    setLastEvidenceStatus(null);
    setLastEvidenceChecks([]);
    setLastStrengths([]);
    setLastImprovements([]);
    setLastNewlyEarned([]);
    setLastAudioVerified(false);
    setMintedNotice(null);
    setStatusNote(
      isAuthenticated
        ? 'Scenario updated. Run Guided Practice Demo, start your live 30s mic, upload audio, or type a pitch.'
        : 'Sign in or create a free account, or click any practice action below to get started.',
    );
    drawIdleWaveform();
  };

  const handleShuffleTopic = (): void => {
    resetScenarioState((topicIndex + 1) % SPEAKER_BOOTH_TOPICS.length);
  };

  const handleSelectScenario = (index: number): void => {
    if (index === topicIndex && status === 'idle') {
      return;
    }
    resetScenarioState(index);
  };

  const verifiedLabel = lastAudioVerified
    ? 'Verified · Audio Provenance'
    : 'Verified · Passport Eligible';
  const remainingSeconds = Math.max(0, 30 - elapsedSeconds);
  const earnedCount = achievements?.earned.length ?? 0;
  const totalRulesCount = achievements?.catalog.length ?? 5;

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
            Record real audio with your microphone, upload an audio clip, or run a guided practice
            rehearsal—every session is evaluated against 5 transparent evidence checks before
            unlocking verified badges.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          data-testid="shuffle-topic-button"
          disabled={status === 'streaming'}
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
              disabled={status === 'streaming'}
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
              <span>Live Microphone &amp; Audio Studio</span>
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
              {status === 'streaming' ? 'Analyzing Delivery...' : 'Run Guided Practice Demo'}
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              data-testid="start-live-mic-button"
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
              data-testid="upload-audio-button"
              disabled={status === 'streaming'}
              onClick={handleUploadButtonClick}
            >
              Upload Audio Clip
            </button>
            <input
              ref={audioInputRef}
              id="booth-audio-upload-input"
              type="file"
              aria-label="Upload audio clip"
              tabIndex={-1}
              accept="audio/wav,audio/webm,audio/ogg,audio/mpeg,audio/mp4"
              className="sr-only"
              data-testid="audio-upload-input"
              disabled={status === 'streaming'}
              onChange={handleAudioFileSelected}
            />

            <button
              type="button"
              className="btn btn-secondary"
              data-testid="analyze-transcript-button"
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
              data-testid="booth-transcript-input"
              className="booth-textarea"
              rows={4}
              maxLength={5000}
              value={transcript}
              placeholder="Choose a scenario and click 'Run Guided Practice Demo', record with your mic, upload an audio clip, or type your pitch here..."
              onChange={(event) => {
                setTranscript(event.target.value);
                if (status !== 'recording') {
                  setElapsedSeconds(0);
                }
              }}
            />
          </div>

          <p className="status-banner" role="status" data-testid="booth-status-note">
            {statusNote}
          </p>
        </div>

        {/* Live Coaching & Evidence Verification HUD */}
        <aside className="booth-hud-col" aria-label="Live speaking coaching feedback">
          <div className="booth-hud-header">
            <h3 className="claim-card-title">Live Coaching &amp; Evidence Audit</h3>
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
              <span className="metric-label">Structure</span>
              <span className="metric-value" data-testid="booth-structure-value">
                {latestMetrics !== null && typeof latestMetrics.structure_score === 'number'
                  ? `${String(latestMetrics.structure_score)}/100`
                  : '—'}
              </span>
            </div>
            <div className="booth-kpi-cell">
              <span className="metric-label">Confidence</span>
              <span className="metric-value" data-testid="booth-confidence-value">
                {latestMetrics !== null ? `${String(latestMetrics.confidence_score)}/100` : '—'}
              </span>
            </div>
          </div>

          <SseTelemetryChart events={streamEvents} reducedMotion={motionBudget.reducedMotion} />

          <div className="booth-detail-row">
            <span className="metric-label">Filler Words Caught</span>
            <div className="booth-filler-chips" data-testid="booth-fillers-list">
              {latestMetrics === null && (
                <span className="booth-muted-hint">Run a scenario to detect filler words</span>
              )}
              {latestMetrics?.filler_words.length === 0 && (
                <span className="badge badge-verified">0 Fillers Detected</span>
              )}
              {latestMetrics?.filler_words.map((word, idx) => (
                <span key={`${word}-${String(idx)}`} className="badge badge-redacted">
                  &ldquo;{word}&rdquo;
                </span>
              ))}
            </div>
          </div>

          <div className="booth-detail-row">
            <span className="metric-label">Actionable Coach Tip</span>
            <p className="booth-coach-tip" data-testid="booth-coach-tip">
              {latestMetrics !== null
                ? latestMetrics.actionable_coach_tip
                : 'Complete a speaking run to receive tailored pacing, clarity, and structure feedback.'}
            </p>
          </div>

          {lastEvidenceChecks.length > 0 && (
            <div className="booth-detail-row" data-testid="evidence-checklist">
              <div className="evidence-header-row">
                <span className="metric-label">Evidence Verification Checks</span>
                <span
                  className={
                    lastEvidenceStatus === 'verified'
                      ? 'badge badge-verified'
                      : 'badge badge-redacted'
                  }
                  data-testid="evidence-verdict-badge"
                >
                  {lastEvidenceStatus === 'verified' ? verifiedLabel : 'Needs Practice'}
                </span>
              </div>
              <ul className="evidence-check-list">
                {lastEvidenceChecks.map((check) => (
                  <li key={check.rule_id} className="evidence-check-item">
                    <span className={check.passed ? 'evidence-pass' : 'evidence-fail'}>
                      {check.passed ? 'PASS' : 'FAIL'}
                    </span>
                    <span className="evidence-label">{check.label}</span>
                    <span className="evidence-actual">
                      {check.actual} ({check.requirement})
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(lastStrengths.length > 0 || lastImprovements.length > 0) && (
            <div className="booth-detail-row" data-testid="coaching-breakdown">
              <span className="metric-label">Strengths &amp; Next Drill</span>
              <ul className="coaching-notes-list">
                {lastStrengths.slice(0, 2).map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {lastImprovements.slice(0, 1).map((item) => (
                  <li key={item} className="coaching-drill-item">
                    Drill: {item}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {lastNewlyEarned.length > 0 && (
            <div className="booth-detail-row" data-testid="newly-earned-achievements">
              <span className="metric-label">Unlocked Verified Achievements</span>
              <div className="booth-filler-chips">
                {lastNewlyEarned.map((badge) => (
                  <span key={badge} className="badge badge-verified">
                    {badge}
                  </span>
                ))}
              </div>
            </div>
          )}

          {streamEvents.length > 0 && (
            <div className="booth-detail-row" data-testid="booth-sse-log">
              <span className="metric-label">Live Checkpoints ({String(streamEvents.length)})</span>
              <ul className="booth-sse-list">
                {streamEvents.map((ev) => {
                  const chunkLabel = ev.chunk_index === 1 ? 'Opening' : 'Midpoint';
                  const stageName =
                    ev.event_type === 'final_summary' ? 'Final summary' : chunkLabel;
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
              disabled={
                !isAuthenticated ||
                lastSessionId === null ||
                !lastQualifiesForPassport ||
                mintingBadge
              }
              onClick={() => {
                void handleMintBadge();
              }}
            >
              {mintingBadge ? 'Saving Verified Badge...' : 'Save Badge to Growth Passport'}
            </button>
          </div>

          {mintedNotice !== null && (
            <p className="status-banner" role="status" data-testid="booth-minted-notice">
              {mintedNotice}
            </p>
          )}
        </aside>
      </div>

      {/* Phase 2 Persisted Practice History & Verified Achievements */}
      {isAuthenticated && (
        <div className="booth-history-grid">
          <div className="history-panel" data-testid="saved-sessions-history">
            <div className="history-panel-header">
              <h3 className="claim-card-title">Saved Practice History</h3>
              <span className="badge badge-cyan">{String(savedSessions.length)} Saved</span>
            </div>

            {savedSessions.length === 0 ? (
              <p className="history-empty-note">
                No saved practice sessions yet. Complete your first speaking run above to build your
                verified history.
              </p>
            ) : (
              <ul className="session-history-list">
                {savedSessions.slice(0, 5).map((session) => (
                  <li key={session.session_id} className="session-history-item">
                    <div className="session-history-top">
                      <strong className="session-history-topic">{session.topic}</strong>
                      <span
                        className={
                          session.evidence_status === 'verified'
                            ? 'badge badge-verified'
                            : 'badge badge-redacted'
                        }
                      >
                        {session.evidence_status === 'verified' ? 'Verified' : 'Needs Practice'}
                      </span>
                    </div>
                    <div className="session-history-meta">
                      <span>{session.confidence_tier}</span>
                      <span>{String(session.wpm)} WPM</span>
                      <span>{String(session.clarity_score)}% clarity</span>
                      <span>{String(session.structure_score)}/100 structure</span>
                      {session.audio_sha256 !== null && <span>Audio Verified</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="history-panel" data-testid="student-achievements-panel">
            <div className="history-panel-header">
              <h3 className="claim-card-title">Verified Achievements</h3>
              <span className="badge badge-verified" data-testid="earned-achievements-count">
                {String(earnedCount)} / {String(totalRulesCount)} Earned
              </span>
            </div>

            <ul className="achievement-list">
              {(achievements?.catalog ?? []).map((rule) => (
                <li
                  key={rule.rule_code}
                  className={`achievement-item${rule.earned ? ' achievement-item-earned' : ''}`}
                  data-testid={`achievement-rule-${rule.rule_code}`}
                >
                  <div className="session-history-top">
                    <strong className="achievement-title">{rule.badge_label}</strong>
                    <span className={rule.earned ? 'badge badge-verified' : 'badge badge-cyan'}>
                      {rule.earned ? 'Earned' : 'Locked'}
                    </span>
                  </div>
                  <p className="achievement-criteria">{rule.criteria_summary}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function coachingResult(finalEvent: SpeakerBoothStreamEvent) {
  if (finalEvent.qualifies_for_passport === true) {
    return `Verified in ${String(finalEvent.latency_ms)}ms · ${finalEvent.confidence_tier} delivery passed all evidence checks and saved to your session history.`;
  }
  const failed = (finalEvent.evidence_checks ?? []).filter((check) => !check.passed);
  if (failed.length === 1 && failed[0]?.rule_id === 'trusted_audio_provenance') {
    return 'Guided practice coaching saved to your history. Record or upload real audio with server speech transcription to unlock a Growth Passport badge.';
  }
  return 'Session saved as Needs Practice. Review the failed evidence checks below before minting a Growth Passport badge.';
}
