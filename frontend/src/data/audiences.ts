import type { AudienceId } from '../types/passport';

export interface AudienceKpi {
  readonly label: string;
  readonly value: string;
  readonly detail: string;
}

export interface AudienceModulePreview {
  readonly badge: string;
  readonly title: string;
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly ctaLabel: string;
  readonly ctaHref: string;
}

export interface AudienceProfile {
  readonly id: AudienceId;
  readonly label: string;
  readonly signalMetric: string;
  readonly heroEyebrow: string;
  readonly heroHeadline: string;
  readonly heroLead: string;
  readonly narrativeFocus: string;
  readonly accentHex: string;
  readonly kpis: readonly [AudienceKpi, AudienceKpi, AudienceKpi];
  readonly featuredModule: AudienceModulePreview;
}

export type StoryMilestoneId =
  | 'speaker-booth'
  | 'streak-ladder'
  | 'university-circles'
  | 'career-vault';

export interface StoryMilestone {
  readonly id: StoryMilestoneId;
  readonly stepNumber: string;
  readonly stageLabel: string;
  readonly transformationArc: string;
  readonly headline: string;
  readonly kineticCopy: string;
  readonly diagnosticTag: string;
  readonly artifactTitle: string;
  readonly artifactMetricLabel: string;
  readonly artifactMetricValue: string;
  readonly artifactBullets: readonly [string, string, string];
}

export const AUDIENCE_ORDER: readonly AudienceId[] = [
  'students',
  'colleges',
  'companies',
  'communities',
];

export const AUDIENCE_PROFILES: Record<AudienceId, AudienceProfile> = {
  students: {
    id: 'students',
    label: 'Students',
    signalMetric: '30S SPEAKER BOOTH',
    heroEyebrow: 'FOR STUDENTS & EMERGING BUILDERS',
    heroHeadline: 'Turn stage fear into verified speaking mastery.',
    heroLead:
      'Step into sub-300ms AI Speaker Booth drills, build resilience on the Pause-on-Loss Streak Ladder, and carry an RFC-compliant SD-JWT Growth Passport into every interview.',
    narrativeFocus:
      'Practice without public humiliation. Every coaching misstep stays cryptographically shielded while your verified fluency tier and streak proof travel anywhere.',
    accentHex: '#f59e0b',
    kpis: [
      {
        label: 'Active Builders',
        value: '5,000+',
        detail: 'Students sharpening impromptu clarity across cohorts',
      },
      {
        label: 'Business Cases',
        value: '400+',
        detail: 'Real boardroom & startup pitch scenarios practiced live',
      },
      {
        label: 'Breakthroughs',
        value: '300+',
        detail: 'Documented stage-fear to confident-speaker milestones',
      },
    ],
    featuredModule: {
      badge: 'FEATURED MODULE // STUDENTS',
      title: '30s AI Speaker Booth & Streak Arena',
      summary:
        'Live Web Audio frequency telemetry paired with FastAPI Server-Sent Events detects filler words ("um", "like"), WPM cadence, and confidence under 300ms—feeding straight into your Pause-on-Loss streak.',
      highlights: [
        'Sub-300ms filler-word and pace telemetry',
        'Pause-on-Loss streak protection without zero-reset anxiety',
        'One-click ES256 SD-JWT Growth Passport minting',
      ],
      ctaLabel: 'Inspect SD-JWT Passport',
      ctaHref: '#passport-section-heading',
    },
  },
  colleges: {
    id: 'colleges',
    label: 'Colleges',
    signalMetric: 'CAMPUS IMMERSION ROI',
    heroEyebrow: 'FOR UNIVERSITIES & PLACEMENT CELLS',
    heroHeadline: 'Quantifiable placement readiness across every campus cohort.',
    heroLead:
      'Launch structured New Delhi University Immersion chapters uniting Wellness, Fluency, and Startup Launchpad circles with zero raw student PII exposure.',
    narrativeFocus:
      'Give faculty and placement directors cohort-level progression metrics while respecting student psychological safety through selective-disclosure architecture.',
    accentHex: '#38bdf8',
    kpis: [
      {
        label: 'Campus Builders',
        value: '5,000+',
        detail: 'Cross-disciplinary undergraduates across active circles',
      },
      {
        label: 'Case Simulations',
        value: '400+',
        detail: 'Faculty-vetted case debates & mock interview rooms',
      },
      {
        label: 'Fear Breakthroughs',
        value: '300+',
        detail: 'First-time speakers completing 30-second live podium runs',
      },
    ],
    featuredModule: {
      badge: 'FEATURED MODULE // COLLEGES',
      title: 'New Delhi University Immersion & Chapter ROI',
      summary:
        'Deploy plug-and-play campus chapters with automated attendance-to-fluency lift tracking, faculty dashboards, and cryptographically signed cohort badges.',
      highlights: [
        'Verified placement-readiness lift per semester cohort',
        'Tri-circle programming: Wellness, Fluency, Startup Launchpad',
        'Zero PII leakage via salted SHA-256 SD-JWT digests',
      ],
      ctaLabel: 'Explore 3D Circle Stage',
      ctaHref: '#spatial-stage-heading',
    },
  },
  companies: {
    id: 'companies',
    label: 'Companies',
    signalMetric: 'SD-JWT TALENT VAULT',
    heroEyebrow: 'FOR HIRING TEAMS & RECRUITERS',
    heroHeadline: 'Verify real communication signal before the first screening call.',
    heroLead:
      'Decode issuer-signed ES256 Growth Passport URLs proving a candidate’s speaking fluency tier, streak consistency, and peer appreciation points—never private coaching logs.',
    narrativeFocus:
      'Replace resume buzzwords with tamper-evident cryptographic credentials verifiable in milliseconds against open JWKS public keys.',
    accentHex: '#34d399',
    kpis: [
      {
        label: 'Verified Pool',
        value: '5,000+',
        detail: 'Builders training on structured verbal synthesis',
      },
      {
        label: 'Case Benchmarks',
        value: '400+',
        detail: 'Standardized executive communication prompts evaluated',
      },
      {
        label: 'Demerit Leakage',
        value: '0 Bytes',
        detail: 'Private coaching logs cryptographically withheld via _sd',
      },
    ],
    featuredModule: {
      badge: 'FEATURED MODULE // COMPANIES',
      title: 'SD-JWT Verified Talent Vault',
      summary:
        'Paste or open any candidate Growth Passport URL to verify ES256 issuer signatures and inspect selectively disclosed fluency tiers, streak longevity, and circle badges.',
      highlights: [
        'Instant ES256 signature verification via public JWKS',
        'Zero exposure to candidate private demerits or PII',
        'High-signal speaking fluency tiers: Articulate to Keynote',
      ],
      ctaLabel: 'Verify a Live Passport',
      ctaHref: '#passport-section-heading',
    },
  },
  communities: {
    id: 'communities',
    label: 'Communities',
    signalMetric: 'MIND NUTRIENTS CIRCLES',
    heroEyebrow: 'FOR PEER CIRCLES & MENTOR NETWORKS',
    heroHeadline: 'High-trust circles engineered for sustained human growth.',
    heroLead:
      'Cultivate Wellness & Mind Nutrients circles, peer feedback sprints, and portable appreciation credentials that reward consistency over vanity clout.',
    narrativeFocus:
      'Every reflection, live critique, and breakthrough compounds inside a safe, low-noise sanctuary built for real craft and mental clarity.',
    accentHex: '#fb7185',
    kpis: [
      {
        label: 'Circle Builders',
        value: '5,000+',
        detail: 'Peer mentors and founders practicing weekly together',
      },
      {
        label: 'Live Case Labs',
        value: '400+',
        detail: 'Collaborative storytelling and startup pitch circles',
      },
      {
        label: 'Podium Wins',
        value: '300+',
        detail: 'Documented community stage-fear breakthroughs',
      },
    ],
    featuredModule: {
      badge: 'FEATURED MODULE // COMMUNITIES',
      title: 'Wellness & Mind Nutrients Circles',
      summary:
        'Host small-group speaking rituals, gratitude-weighted appreciation ledgers, and Pause-on-Loss streak cohorts that protect burnout while sustaining momentum.',
      highlights: [
        'Structured 30-minute peer fluency & mind-nutrients rituals',
        'Portable appreciation points backed by signed credentials',
        'Battery-adaptive, accessible stage interfaces on any device',
      ],
      ctaLabel: 'Walk the 4-Stage Story',
      ctaHref: '#story-section-heading',
    },
  },
};

export const IMPACT_STORY_MILESTONES: readonly StoryMilestone[] = [
  {
    id: 'speaker-booth',
    stepNumber: '01',
    stageLabel: 'STAGE FEAR -> IMPROMPTU FLUENCY',
    transformationArc: 'Break the first-30-second freeze',
    headline: '30s AI Speaker Booth',
    kineticCopy:
      'Step onto a distraction-free obsidian podium. Live Web Audio waveforms and sub-300ms FastAPI diagnostics surface filler words and pacing drift before stage fright locks in.',
    diagnosticTag: 'SSE LATENCY < 300MS // WEB AUDIO FFT',
    artifactTitle: 'Live Speech Telemetry Frame',
    artifactMetricLabel: 'CADENCE & CLARITY',
    artifactMetricValue: '142 WPM / 0 FILLERS',
    artifactBullets: [
      'Real-time filler detection ("um", "uh", "like")',
      'Confidence calibration without punitive judgment',
      'Rate-limited FastAPI inference via SlowAPI',
    ],
  },
  {
    id: 'streak-ladder',
    stepNumber: '02',
    stageLabel: 'IMPROMPTU FLUENCY -> STREAK MASTERY',
    transformationArc: 'Momentum that survives exam week',
    headline: 'Pause-on-Loss Streak Ladder',
    kineticCopy:
      'Traditional streak apps punish one missed day by erasing months of effort. InteractUp pauses your ladder rung on rest days so 300+ speakers sustain long-horizon confidence.',
    diagnosticTag: 'RESILIENCE MECHANIC // ZERO-RESET SHIELD',
    artifactTitle: 'Pause-on-Loss Ladder State',
    artifactMetricLabel: 'ACTIVE STREAK SHIELD',
    artifactMetricValue: '42 DAYS PROTECTED',
    artifactBullets: [
      'Pauses instead of wiping mastery progress on missed days',
      'Weekly appreciation points compound into tier upgrades',
      'Scientifically lowers practice-avoidance anxiety',
    ],
  },
  {
    id: 'university-circles',
    stepNumber: '03',
    stageLabel: 'STREAK MASTERY -> COLLECTIVE CRAFT',
    transformationArc: 'Grow inside three orbital circles',
    headline: 'University Immersion & Circles',
    kineticCopy:
      'Solo drills evolve into real rooms. Across New Delhi University Immersion chapters, 5,000+ builders tackle 400+ business cases inside Wellness, Fluency, and Startup Launchpad circles.',
    diagnosticTag: '3 ORBITAL CIRCLES // 400+ BUSINESS CASES',
    artifactTitle: 'Orbital Circle Topology',
    artifactMetricLabel: 'COHORT NETWORK',
    artifactMetricValue: '5,000+ BUILDERS',
    artifactBullets: [
      'Wellness & Mind Nutrients grounding rituals',
      'Fluency sprints with peer appreciation scoring',
      'Startup Launchpad case defense & investor Q&A',
    ],
  },
  {
    id: 'career-vault',
    stepNumber: '04',
    stageLabel: 'COLLECTIVE CRAFT -> SOVEREIGN CAREER VAULT',
    transformationArc: 'Prove mastery on your own terms',
    headline: 'Career Vault & SD-JWT Passport',
    kineticCopy:
      'When recruiters ask for proof, share one ES256 Growth Passport URL. Your fluency tier and streak verify cryptographically while private demerit notes stay sealed behind salted SHA-256 hashes.',
    diagnosticTag: 'RFC SD-JWT // ES256 SELECTIVE DISCLOSURE',
    artifactTitle: 'Sovereign Credential Envelope',
    artifactMetricLabel: 'CRYPTOGRAPHIC PRIVACY',
    artifactMetricValue: '0 PRIVATE LEAKS',
    artifactBullets: [
      'Discloses fluency_tier, streak_count & appreciation_points',
      'Cryptographically withholds private_demerit_points & PII',
      'Verifiable offline or via open ES256 JWKS endpoint',
    ],
  },
];
