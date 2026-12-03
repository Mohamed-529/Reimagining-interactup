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
    signalMetric: '30-Second Speaking Studio',
    heroEyebrow: 'For Students & Emerging Builders',
    heroHeadline: 'Turn stage fear into verified speaking mastery.',
    heroLead:
      'Rehearse impromptu pitches in a private speaking studio, protect your daily momentum with Pause-on-Loss streaks, and share a tamper-proof Growth Passport with recruiters.',
    narrativeFocus:
      'Practice without public embarrassment. Coaching slip-ups stay private in your personal vault while your verified speaking tier and consistency travel anywhere.',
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
      badge: 'Student Workspace',
      title: '30s AI Speaker Booth & Streak Arena',
      summary:
        'Live voice analysis catches filler words ("um", "like"), tracks speaking pace, and delivers instant coaching feedback—building your verified streak without zero-reset anxiety.',
      highlights: [
        'Instant filler-word and pacing feedback as you speak',
        'Pause-on-Loss streak protection for exam weeks and rest days',
        'One-click verified Growth Passport ready for applications',
      ],
      ctaLabel: 'Open Speaking Studio',
      ctaHref: '#speaker-booth-section',
    },
  },
  colleges: {
    id: 'colleges',
    label: 'Colleges',
    signalMetric: 'Campus Immersion & Outcomes',
    heroEyebrow: 'For Universities & Placement Cells',
    heroHeadline: 'Quantifiable placement readiness across every campus cohort.',
    heroLead:
      'Launch structured New Delhi University Immersion chapters uniting Wellness, Fluency, and Startup Launchpad circles—while keeping every student’s personal coaching logs private.',
    narrativeFocus:
      'Give faculty and placement directors clear cohort progression insights while protecting student psychological safety by design.',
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
      badge: 'Campus Programs',
      title: 'New Delhi University Immersion & Chapter ROI',
      summary:
        'Deploy plug-and-play campus chapters with attendance-to-fluency lift tracking, faculty cohort views, and verified student achievement credentials.',
      highlights: [
        'Measured communication lift across every semester cohort',
        'Tri-circle programming: Wellness, Fluency, and Startup Launchpad',
        'Private student reflections sealed away from external sharing',
      ],
      ctaLabel: 'Explore Campus Circles',
      ctaHref: '#spatial-stage-section',
    },
  },
  companies: {
    id: 'companies',
    label: 'Companies',
    signalMetric: 'Verified Talent Vault',
    heroEyebrow: 'For Hiring Teams & Recruiters',
    heroHeadline: 'Verify real communication signal before the first screening call.',
    heroLead:
      'Open a candidate’s Growth Passport to instantly confirm speaking fluency, practice consistency, and earned circle badges—without ever touching private coaching notes.',
    narrativeFocus:
      'Replace unverified resume claims with authentic, tamper-proof communication credentials checked in seconds.',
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
        label: 'Private Data Exposed',
        value: 'Zero',
        detail: 'Coaching notes and personal contact details remain sealed',
      },
    ],
    featuredModule: {
      badge: 'Recruiter Verification',
      title: 'SD-JWT Verified Talent Vault',
      summary:
        'Paste or open any candidate’s shared Growth Passport link to verify authenticity and inspect their approved speaking tier, streak consistency, and circle badges.',
      highlights: [
        'Instant authenticity verification against issuer credentials',
        'Strict privacy boundary—private practice logs never appear',
        'Clear speaking mastery levels from Foundations to Keynote',
      ],
      ctaLabel: 'Verify a Candidate Passport',
      ctaHref: '#recruiter-portal-section',
    },
  },
  communities: {
    id: 'communities',
    label: 'Communities',
    signalMetric: 'Peer & Wellness Circles',
    heroEyebrow: 'For Peer Circles & Mentor Networks',
    heroHeadline: 'High-trust circles designed for sustained human growth.',
    heroLead:
      'Cultivate Wellness & Mind Nutrients circles, peer feedback sprints, and portable appreciation credentials that reward consistency over vanity metrics.',
    narrativeFocus:
      'Every reflection, live critique, and breakthrough compounds inside a calm, supportive sanctuary built for craft and mental clarity.',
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
      badge: 'Peer Networks',
      title: 'Wellness & Mind Nutrients Circles',
      summary:
        'Host small-group speaking rituals, peer appreciation sessions, and Pause-on-Loss streak cohorts that prevent burnout while sustaining weekly momentum.',
      highlights: [
        'Structured 30-minute peer fluency & Mind Nutrients rituals',
        'Portable appreciation recognition backed by verified credentials',
        'Calm, accessible experience built for every device',
      ],
      ctaLabel: 'Explore Peer Circles',
      ctaHref: '#spatial-stage-section',
    },
  },
};

export const IMPACT_STORY_MILESTONES: readonly StoryMilestone[] = [
  {
    id: 'speaker-booth',
    stepNumber: '01',
    stageLabel: 'Stage Fear -> Impromptu Fluency',
    transformationArc: 'Break the first-30-second freeze',
    headline: '30-Second Speaking Studio',
    kineticCopy:
      'Step onto a calm, private practice stage. Live voice waveforms and instant coaching feedback highlight filler words and pacing drift before stage fright locks in.',
    diagnosticTag: 'Instant Pace & Clarity Coaching',
    artifactTitle: 'Live Speech Coaching Snapshot',
    artifactMetricLabel: 'Cadence & Clarity',
    artifactMetricValue: '142 WPM · 0 Fillers',
    artifactBullets: [
      'Catches filler words ("um", "uh", "like") in real time',
      'Actionable pacing advice without harsh public scoring',
      'Practice with your microphone or guided scenarios',
    ],
  },
  {
    id: 'streak-ladder',
    stepNumber: '02',
    stageLabel: 'Impromptu Fluency -> Streak Mastery',
    transformationArc: 'Momentum that survives exam week',
    headline: 'Pause-on-Loss Streak Ladder',
    kineticCopy:
      'Traditional streak apps punish one missed day by erasing months of effort. InteractUp pauses your ladder rung on rest days so 300+ speakers sustain long-horizon confidence.',
    diagnosticTag: 'Zero-Reset Streak Protection',
    artifactTitle: 'Protected Streak Ladder',
    artifactMetricLabel: 'Active Streak Shield',
    artifactMetricValue: '42 DAYS PROTECTED',
    artifactBullets: [
      'Pauses instead of wiping mastery progress on missed days',
      'Weekly appreciation points compound into tier upgrades',
      'Lowers practice-avoidance anxiety during busy weeks',
    ],
  },
  {
    id: 'university-circles',
    stepNumber: '03',
    stageLabel: 'Streak Mastery -> Collective Craft',
    transformationArc: 'Grow inside peer-led circles',
    headline: 'University Immersion & Circles',
    kineticCopy:
      'Solo drills evolve into real rooms. Across New Delhi University Immersion chapters, 5,000+ builders tackle 400+ business cases inside Wellness, Fluency, and Startup Launchpad circles.',
    diagnosticTag: '5 Peer Circles · 400+ Live Cases',
    artifactTitle: 'Campus & Peer Network',
    artifactMetricLabel: 'Active Network',
    artifactMetricValue: '5,000+ Builders',
    artifactBullets: [
      'Wellness & Mind Nutrients grounding rituals',
      'Fluency sprints with peer appreciation scoring',
      'Startup Launchpad case defense & investor Q&A',
    ],
  },
  {
    id: 'career-vault',
    stepNumber: '04',
    stageLabel: 'Collective Craft -> Verified Proof',
    transformationArc: 'Prove mastery on your own terms',
    headline: 'Private Growth Passport',
    kineticCopy:
      'When recruiters ask for proof, share one verified Growth Passport link. Your speaking tier and streak verify instantly while private coaching notes stay sealed away.',
    diagnosticTag: 'Selective Privacy Protection',
    artifactTitle: 'Verified Candidate Credential',
    artifactMetricLabel: 'Privacy Guarantee',
    artifactMetricValue: '0 PRIVATE LEAKS',
    artifactBullets: [
      'Shares verified speaking tier, streak & earned circles',
      'Keeps private coaching notes, demerits & personal email sealed',
      'Tamper-proof verification for campus and hiring teams',
    ],
  },
];
