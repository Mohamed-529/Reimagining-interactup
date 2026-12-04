import { type ReactNode, useState } from 'react';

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
  const [previewVerified, setPreviewVerified] = useState<boolean>(false);

  return (
    <section
      id="passport-preview-section"
      className="landing-preview-band landing-passport-band"
      aria-labelledby="passport-preview-heading"
      data-testid="landing-passport-preview"
    >
      <div className="container landing-passport-grid">
        <div className="landing-passport-editorial">
          <span className="preview-kicker">VERIFY CANDIDATE PASSPORT</span>
          <h2 id="passport-preview-heading" className="preview-editorial-heading">
            Authentic proof for hiring teams. Complete privacy for learners.
          </h2>
          <p className="preview-editorial-copy">
            Every Growth Passport reveals only verified speaking milestones—fluency tier, streak
            consistency, and earned circles—while practice mistakes, coaching notes, and personal
            contact details remain strictly sealed inside the student vault.
          </p>
          <div className="landing-passport-ctas">
            <button
              type="button"
              className="btn-cinematic-primary"
              data-testid="landing-verify-preview-btn"
              onClick={() => {
                setPreviewVerified(true);
              }}
            >
              {previewVerified ? 'Credential Verified Authentic' : 'Preview Instant Verification'}
            </button>
            <button
              type="button"
              className="btn-cinematic-ghost"
              data-testid="passport-open-studio-btn"
              onClick={() => {
                onOpenStudio('#recruiter-portal-section');
              }}
            >
              Open Full Verifier in Studio &rarr;
            </button>
          </div>
        </div>

        <div className="landing-passport-card" aria-label="Growth Passport selective disclosure preview">
          <div className="landing-passport-card-top">
            <div>
              <span className="passport-card-eyebrow">GROWTH PASSPORT PREVIEW</span>
              <h3 className="passport-card-holder">{studentName}</h3>
            </div>
            <span
              className={`badge ${previewVerified ? 'badge-verified' : 'badge-cyan'}`}
              data-testid="landing-passport-status"
            >
              {previewVerified ? 'Verified Authentic' : 'Selective Disclosure'}
            </span>
          </div>

          <div className="landing-passport-columns">
            <div className="landing-passport-col">
              <span className="passport-col-label">Shared Publicly</span>
              <dl className="passport-mini-dl">
                <div>
                  <dt>Speaking Streak</dt>
                  <dd>{streakCount > 0 ? `${String(streakCount)} Verified Days` : 'Pause-on-Loss Ready'}</dd>
                </div>
                <div>
                  <dt>Active Circles</dt>
                  <dd>
                    {joinedCirclesCount > 0
                      ? `${String(joinedCirclesCount)} / 5 Joined`
                      : 'Fluency · Startup Launchpad'}
                  </dd>
                </div>
                <div>
                  <dt>Authenticity</dt>
                  <dd>{previewVerified ? 'Signature Intact · Active' : 'Tamper & Revocation Safe'}</dd>
                </div>
              </dl>
            </div>

            <div className="landing-passport-col landing-passport-col-sealed">
              <span className="passport-col-label passport-col-label-sealed">Private Student Vault</span>
              <dl className="passport-mini-dl">
                <div>
                  <dt>Practice Demerits</dt>
                  <dd className="sealed-value">Hidden · Never Shared</dd>
                </div>
                <div>
                  <dt>Coaching Notes</dt>
                  <dd className="sealed-value">Hidden · Never Shared</dd>
                </div>
                <div>
                  <dt>Personal Email</dt>
                  <dd className="sealed-value">Hidden · Never Shared</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
