import { useState, useEffect } from 'react';

function useMicrophone() {
  const [active, setActive] = useState(false);
  const [note, setNote] = useState('Check microphone access for 10 seconds. No audio is saved.');

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    const end = () => {
      setActive(false);
      setNote('Microphone check stopped.');
    };
    const timer = window.setTimeout(end, 10000);
    if (
      typeof navigator.mediaDevices !== 'undefined' &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
    ) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((value) => {
          if (cancelled) {
            value.getTracks().forEach((t) => {
              t.stop();
            });
            return;
          }
          stream = value;
          setNote('Microphone connected. No audio is saved.');
        })
        .catch(() => {
          if (!cancelled) setNote('Microphone unavailable. Check site permissions and retry.');
        });
    } else setNote('This browser does not support microphone access.');
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => {
        t.stop();
      });
    };
  }, [active]);
  return {
    active,
    note,
    toggle: () => {
      setNote(active ? 'Microphone check stopped.' : 'Checking access…');
      setActive(!active);
    },
  };
}
export function LandingCadencePreview({
  savedSessionCount,
  onOpenStudio,
}: Readonly<{
  savedSessionCount: number;
  reducedMotion: boolean;
  onOpenStudio: (hash?: string) => void;
}>) {
  const mic = useMicrophone();
  return (
    <section className="stack" data-testid="landing-cadence-preview">
      <h2>Microphone check</h2>
      <span role="status">{mic.note}</span>
      <button className="btn btn-secondary" data-testid="landing-mic-check-btn" onClick={mic.toggle}>
        {mic.active ? 'Stop check' : 'Check microphone'}
      </button>
      <p>{savedSessionCount} verified sessions saved</p>
      <button
        className="btn btn-primary"
        onClick={() => {
          onOpenStudio('#speaker-booth-section');
        }}
      >
        Go to Speaking Studio
      </button>
    </section>
  );
}
