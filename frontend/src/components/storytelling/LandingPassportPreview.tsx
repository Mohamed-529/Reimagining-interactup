import { type ReactNode } from 'react';

interface LandingPassportPreviewProps {
  readonly studentName: string;
  readonly streakCount: number;
  readonly joinedCirclesCount: number;
  readonly onOpenStudio: (hash?: string) => void;
}

export function LandingPassportPreview({
  studentName,
  streakCount,
  joinedCirclesCount,
  onOpenStudio,
}: LandingPassportPreviewProps): ReactNode {
  return (
    <section
      id="passport-preview-section"
      className="landing-preview-band landing-passport-band"
      aria-labelledby="passport-preview-heading"
      data-testid="landing-passport-preview"
    >
      <div className="container landing-passport-grid">
        <div className="landing-passport-editorial">
          <span className="preview-kicker">GROWTH PASSPORT · ILLUSTRATIVE PREVIEW</span>
          <h2 id="passport-preview-heading" className="preview-editorial-heading">
            Share your milestones without sharing your private practice notes.
          </h2>
          <p className="preview-editorial-copy">
            This is a layout preview, not a verified credential. Only the live verifier checks
            a real passport signature and revocation status. Private coaching notes and contact
            details are excluded from approved public presentations.
          </p>
          <div className="landing-passport-ctas">
            <button
              type="button"
              className="btn-cinematic-primary"
              data-testid="landing-verify-preview-btn"
              onClick={() => {
                onOpenStudio('#recruiter-portal-section');
              }}
            >
              Open Real Credential Verifier
            </button>
            <button
              type="button"
              className="btn-cinematic-ghost"
              data-testid="passport-open-studio-btn"
              onClick={() => {
                onOpenStudio('#speaker-booth-section');
              }}
            >
              Explore Speaking Studio &rarr;
            </button>
          </div>
        </div>

        <div className="landing-passport-card" aria-label="Illustrative Growth Passport selective disclosure layout">
          <div className="landing-passport-card-top">
            <div>
              <span className="passport-card-eyebrow">PASSPORT LAYOUT · NOT A CREDENTIAL</span>
              <h3 className="passport-card-holder">{studentName}</h3>
            </div>
            <span className="badge badge-cyan" data-testid="landing-passport-status">
              Preview only · Not verified
            </span>
          </div>

          <div className="landing-passport-columns">
            <div className="landing-passport-col">
              <span className="passport-col-label">Potentially Shareable</span>
              <dl className="passport-mini-dl">
                <div>
                  <dt>Speaking Streak</dt>
                  <dd>{String(streakCount)} recorded days</dd>
                </div>
                <div>
                  <dt>Active Circles</dt>
                  <dd>{String(joinedCirclesCount)} / 5 Joined</dd>
                </div>
                <div>
                  <dt>Authenticity</dt>
                  <dd>Not checked · Use live verifier</dd>
                </div>
              </dl>
            </div>

            <div className="landing-passport-col landing-passport-col-sealed">
              <span className="passport-col-label passport-col-label-sealed">Private Student Vault</span>
              <dl className="passport-mini-dl">
                <div>
                  <dt>Practice Demerits</dt>
                  <dd className="sealed-value">Not shared</dd>
                </div>
                <div>
                  <dt>Coaching Notes</dt>
                  <dd className="sealed-value">Not shared</dd>
                </div>
                <div>
                  <dt>Personal Email</dt>
                  <dd className="sealed-value">Not shared</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
