export type AudienceId = 'students' | 'colleges' | 'companies' | 'communities';

export type CircleId =
  | 'fluency-debates'
  | 'wellness-circles'
  | 'startup-launchpad'
  | 'mind-nutrients'
  | 'university-immersion';

export type FluencyTier = 'Foundations' | 'Articulate' | 'Persuasive' | 'Keynote';

export type RankTier = 'Warmup' | 'Fluent' | 'Keynote' | 'Sovereign';

export type UserRole = 'student' | 'college_admin' | 'recruiter' | 'platform_admin';

export type PublicDisclosableClaim =
  | 'fluency_tier'
  | 'streak_count'
  | 'appreciation_points'
  | 'circle_badges';

export interface AuthUserResponse {
  readonly user_id: string;
  readonly email: string;
  readonly display_alias: string;
  readonly role: UserRole;
  readonly college_id: string | null;
  readonly student_id: string | null;
  readonly created_at: string;
}

export interface AuthSessionResponse {
  readonly user: AuthUserResponse;
  readonly csrf_token: string;
  readonly expires_at: string;
}

export interface AuthLogoutResponse {
  readonly logged_out: true;
}

export interface AuthRegisterRequest {
  readonly email: string;
  readonly password: string;
  readonly display_alias: string;
  readonly college_slug?: string;
}

export interface AuthLoginRequest {
  readonly email: string;
  readonly password: string;
}

export interface PublicPassportMintResponse {
  passport_id: string;
  issuer: string;
  public_presentation_token: string;
  public_passport_url: string;
  disclosed_claims: string[];
  redacted_digest_count: number;
  fluency_tier: FluencyTier;
  streak_count: number;
  appreciation_points: number;
  circle_badges: string[];
}

export interface PassportRevokeResponse {
  readonly passport_id: string;
  readonly status: 'revoked';
  readonly revoked_at: string;
}

export interface StudentPublicStateResponse {
  student_id: string;
  college_id?: string | null;
  display_alias: string;
  joined_circles: CircleId[];
  earned_badges: string[];
  fluency_tier: FluencyTier;
  streak_count: number;
  streak_paused: boolean;
  rank_tier: RankTier;
  appreciation_points: number;
  completed_sessions: number;
  updated_at: string;
}

export interface PassportVerifyResponse {
  verified: boolean;
  passport_id: string;
  issuer: string;
  subject: string;
  college_id?: string | null;
  display_alias: string;
  disclosed_claims: Record<string, string | number | string[]>;
  hidden_digest_count: number;
  algorithm: string;
}

export interface VerifiedPassportSnapshot {
  readonly issued: PublicPassportMintResponse;
  readonly verified: PassportVerifyResponse;
  readonly source: 'inspector' | 'speaker-booth';
}

export interface SpeakerBoothStreamRequest {
  readonly topic: string;
  readonly transcript: string;
  readonly duration_seconds: number;
}

export interface SpeakerBoothStreamEvent {
  readonly event_type: 'chunk_metrics' | 'final_summary';
  readonly chunk_index: number;
  readonly total_chunks: number;
  readonly wpm: number;
  readonly filler_words: string[];
  readonly filler_count: number;
  readonly clarity_score: number;
  readonly confidence_score: number;
  readonly confidence_tier: FluencyTier;
  readonly actionable_coach_tip: string;
  readonly latency_ms: number;
  readonly session_id?: string | null;
}

export interface SpeakerBadgeMintRequest {
  readonly session_id: string;
}

export interface HealthResponse {
  status: 'ok' | 'unavailable';
  service: string;
  version: string;
  environment: string;
  mongodb_connected: boolean;
  storage_backend: string;
  sd_jwt_algorithm: string;
}
