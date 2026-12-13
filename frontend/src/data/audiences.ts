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
    heroHeadline: 'Build speaking confidence, one practice at a time.',
    heroLead:
      'Rehearse short pitches, keep track of practice and share eligible milestones through a selectively disclosed Growth Passport.',
    narrativeFocus:
      'Practice with private coaching notes. Eligible audio-backed milestones can be presented through a separately verified credential.',
    accentHex: '#f59e0b',
    kpis: [
      { label: 'Speaking format', value: '30s', detail: 'Short guided speaking practice prompts' },
      { label: 'Peer circles', value: '5', detail: 'Explore five themed circles in the studio' },
      { label: 'Credential sharing', value: 'Opt-in', detail: 'Choose when to present eligible milestones' },
    ],
    featuredModule: {
      badge: 'Student Workspace',
      title: '30s AI Speaker Booth & Streak Arena',
      summary:
        'Live voice analysis catches filler words ("um", "like"), tracks speaking pace, and delivers instant coaching feedback—building your verified streak without zero-reset anxiety.',
      highlights: [
        'Speaking feedback on pacing, filler words and structure',
        'Pause-on-Loss streak protection for exam weeks and rest days',
        'Opt-in Growth Passport sharing for eligible milestones',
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
    heroHeadline: 'A clearer way to support students as they practice and grow.',
    heroLead:
      'Explore how campus circles could bring speaking practice, peer support and startup conversations together while keeping student coaching notes private.',
    narrativeFocus:
      'Explore a tenant-scoped student workspace and evidence-backed participation records.',
    accentHex: '#38bdf8',
    kpis: [
      { label: 'Campus programs', value: 'Circles', detail: 'Explore peer-led formats for student engagement' },
      { label: 'Admin scope', value: 'Tenant', detail: 'College account data is access controlled' },
      { label: 'Outcome reporting', value: 'Evidence', detail: 'Review recorded activity rather than estimated placement figures' },
    ],
    featuredModule: {
      badge: 'Campus Programs',
      title: 'Campus Circles & Participation Workspace',
      summary:
        'Explore campus circles, student practice tools and participation records. Any institution-wide rollout needs agreement with InteractUp.',
      highlights: [
        'Review recorded activity instead of estimating communication lift',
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
      'Verify the signature and status of a presented Growth Passport rather than relying on a visual badge.',
    accentHex: '#34d399',
    kpis: [
      { label: 'Credential format', value: 'SD-JWT', detail: 'Selective-disclosure signed credential format' },
      { label: 'Authenticity', value: 'Verify', detail: 'Check presented signatures and revocation status' },
      { label: 'Privacy', value: 'Selective', detail: 'View the claims explicitly disclosed for verification' },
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
      'Explore themed peer circles, guided practice and optional credential sharing.',
    narrativeFocus:
      'Use private practice and peer-circle tools to support individual learning.',
    accentHex: '#fb7185',
    kpis: [
      { label: 'Peer circles', value: '5', detail: 'Five themed studio circles are available to explore' },
      { label: 'Membership', value: 'Opt-in', detail: 'Students choose which circles to join' },
      { label: 'Recognition', value: 'Badges', detail: 'View achievements backed by stored session evidence' },
    ],
    featuredModule: {
      badge: 'Peer Networks',
      title: 'Wellness & Mind Nutrients Circles',
      summary:
        'Explore speaking and peer-circle workflows. Programme availability and actual event dates require confirmation.',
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
    artifactMetricValue: 'Example · 142 WPM',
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
      'Pause-on-Loss preserves the recorded streak rung after a missed practice day. This is a feature description, not an organisation-wide outcome statistic.',
    diagnosticTag: 'Zero-Reset Streak Protection',
    artifactTitle: 'Protected Streak Ladder',
    artifactMetricLabel: 'Active Streak Shield',
    artifactMetricValue: 'STREAK PAUSE DEMO',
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
      'Solo drills evolve into real rooms. The current workspace provides themed peer circles for speaking, wellbeing and startup practice. Campus adoption numbers are not yet verified.',
    diagnosticTag: '5 Themed Peer Circles',
    artifactTitle: 'Campus & Peer Network',
    artifactMetricLabel: 'Active Network',
    artifactMetricValue: '5 Circles',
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
      'When you choose to share a real Growth Passport, the verifier checks its signature and status while withholding private coaching notes.',
    diagnosticTag: 'Selective Privacy Protection',
    artifactTitle: 'Verified Candidate Credential',
    artifactMetricLabel: 'Privacy Guarantee',
    artifactMetricValue: 'SELECTIVE SHARING',
    artifactBullets: [
      'Shares verified speaking tier, streak & earned circles',
      'Keeps private coaching notes, demerits & personal email sealed',
      'Tamper-proof verification for campus and hiring teams',
    ],
  },
];
