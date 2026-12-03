import type { CircleId } from '../types/passport';

export type NodeGeometryKind = 'octahedron' | 'dodecahedron' | 'icosahedron' | 'tetrahedron' | 'box';

export interface CircleNodeSpec {
  readonly id: CircleId;
  readonly name: string;
  readonly shortName: string;
  readonly badgeLabel: string;
  readonly tagline: string;
  readonly activePeers: number;
  readonly nextBatch: string;
  readonly durationLabel: string;
  readonly accentHex: string;
  readonly rituals: readonly [string, string, string];
  readonly orbitRadius: number;
  readonly orbitAngleRad: number;
  readonly elevationY: number;
  readonly geometryKind: NodeGeometryKind;
  readonly svgX: number;
  readonly svgY: number;
}

export interface SpeakerTopicSpec {
  readonly id: string;
  readonly label: string;
  readonly category: string;
  readonly prompt: string;
  readonly simulatedTranscript: string;
  readonly simulatedDurationSeconds: number;
}

export const CIRCLE_ORDER: readonly CircleId[] = [
  'fluency-debates',
  'wellness-circles',
  'startup-launchpad',
  'mind-nutrients',
  'university-immersion',
];

export const INTERACTUP_CIRCLES: Record<CircleId, CircleNodeSpec> = {
  'fluency-debates': {
    id: 'fluency-debates',
    name: 'Fluency & Impromptu Debates',
    shortName: 'Fluency Debates',
    badgeLabel: 'Fluency Debates',
    tagline: '30-second live podium rounds with zero-shame filler telemetry and rapid rebuttal coaching.',
    activePeers: 482,
    nextBatch: 'Today · 7:30 PM IST',
    durationLabel: '30-min live sprint',
    accentHex: '#f59e0b',
    rituals: [
      '30-second cold-topic opening sprints',
      'Peer appreciation points weighted by clarity',
      'Direct progression toward Keynote speaking tier',
    ],
    orbitRadius: 2.15,
    orbitAngleRad: 0.15,
    elevationY: 0.25,
    geometryKind: 'octahedron',
    svgX: 282,
    svgY: 74,
  },
  'wellness-circles': {
    id: 'wellness-circles',
    name: 'Wellness & Peer Support Circles',
    shortName: 'Wellness Circles',
    badgeLabel: 'Wellness Circles',
    tagline: 'Low-pressure listening sanctuaries designed to lower stage anxiety and exam-week burnout.',
    activePeers: 364,
    nextBatch: 'Today · 8:30 PM IST',
    durationLabel: '25-min guided reset',
    accentHex: '#34d399',
    rituals: [
      'Breathwork & voice-grounding warmups',
      'Confidential peer reflection without public scoring',
      'Pause-on-Loss streak protection sync',
    ],
    orbitRadius: 2.25,
    orbitAngleRad: 1.42,
    elevationY: -0.32,
    geometryKind: 'dodecahedron',
    svgX: 306,
    svgY: 184,
  },
  'startup-launchpad': {
    id: 'startup-launchpad',
    name: 'Startup Launchpad & Co-Founder Hub',
    shortName: 'Startup Launchpad',
    badgeLabel: 'Startup Launchpad',
    tagline: 'Founder-grade elevator pitches, moat teardowns, and co-founder matching across campuses.',
    activePeers: 295,
    nextBatch: 'Tomorrow · 6:00 PM IST',
    durationLabel: '45-min pitch lab',
    accentHex: '#38bdf8',
    rituals: [
      '60-second seed-investor defense drills',
      '400+ live startup business case critiques',
      'Verifiable founder communication credentials',
    ],
    orbitRadius: 2.05,
    orbitAngleRad: 2.68,
    elevationY: 0.36,
    geometryKind: 'icosahedron',
    svgX: 182,
    svgY: 224,
  },
  'mind-nutrients': {
    id: 'mind-nutrients',
    name: 'Mind Nutrients (10-Min Casing Batches)',
    shortName: 'Mind Nutrients',
    badgeLabel: 'Mind Nutrients',
    tagline: 'High-signal 10-minute structured case breakdowns sharpening executive synthesis daily.',
    activePeers: 518,
    nextBatch: 'Daily · 9:00 PM IST',
    durationLabel: '10-min micro-case',
    accentHex: '#fb7185',
    rituals: [
      '10-minute rapid MECE case framing drills',
      'One-sentence boardroom conclusion practice',
      'Daily streak ladder multiplier batches',
    ],
    orbitRadius: 2.3,
    orbitAngleRad: 3.92,
    elevationY: -0.22,
    geometryKind: 'tetrahedron',
    svgX: 66,
    svgY: 174,
  },
  'university-immersion': {
    id: 'university-immersion',
    name: 'University Immersion Chapters',
    shortName: 'University Immersion',
    badgeLabel: 'University Immersion',
    tagline: 'New Delhi & national campus immersion chapters bridging classroom theory to recruiter-ready poise.',
    activePeers: 640,
    nextBatch: 'Sat · 11:00 AM IST',
    durationLabel: '90-min campus jam',
    accentHex: '#a78bfa',
    rituals: [
      'New Delhi University Immersion flagship cohorts',
      'Inter-college case symposiums & placement drills',
      'Privacy-preserving faculty ROI telemetry',
    ],
    orbitRadius: 2.1,
    orbitAngleRad: 5.18,
    elevationY: 0.14,
    geometryKind: 'box',
    svgX: 84,
    svgY: 74,
  },
};

export const SPEAKER_BOOTH_TOPICS: readonly SpeakerTopicSpec[] = [
  {
    id: 'startup-pitch',
    label: '60s Startup Pitch',
    category: 'Startup Pitch',
    prompt: 'Pitch an AI study copilot that bans passive doomscrolling to seed investors.',
    simulatedTranscript:
      'Every night millions of students open study apps and end up scrolling reels for two hours. Our copilot replaces passive feeds with thirty second live verbal recall sprints. You explain one concept aloud, get instant clarity feedback, and lock in your Pause on Loss streak without judgment. Instead of measuring screen time, we verify real mastery you can prove to recruiters.',
    simulatedDurationSeconds: 26.5,
  },
  {
    id: 'debate-rebuttal',
    label: 'Impromptu Debate Rebuttal',
    category: 'Debate Rebuttal',
    prompt: 'Should universities replace 3-hour written exams with 5-minute live defense pitches?',
    simulatedTranscript:
      'Um written exams basically reward cramming, whereas a five minute live defense proves whether you actually understand the trade offs. Like in real engineering and product teams, nobody hands you a quiet exam booklet—you synthesize decisions out loud under tight clocks. Replacing half of rote exams with structured oral cases would cure campus stage fear before graduation.',
    simulatedDurationSeconds: 26.0,
  },
  {
    id: 'campus-leadership',
    label: 'Campus Leadership Intro',
    category: 'Campus Leadership',
    prompt: 'Introduce yourself as the new chapter lead welcoming 80 first-year builders.',
    simulatedTranscript:
      'Welcome everyone to our campus builder chapter. Six months ago I froze during my first club presentation, and today I am hosting eighty of you in this room. This semester our focus is simple: ten minute weekly case drills, honest peer feedback, and zero judgment when someone stumbles. Show up twice a week, protect your streak, and by placement season your confidence will speak for itself.',
    simulatedDurationSeconds: 27.0,
  },
];
