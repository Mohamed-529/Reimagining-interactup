export type AudienceId = 'students' | 'colleges' | 'companies' | 'communities';

export type CircleId =
  | 'fluency-debates'
  | 'wellness-circles'
  | 'startup-launchpad'
  | 'mind-nutrients'
  | 'university-immersion';

export type FluencyTier = 'Foundations' | 'Articulate' | 'Persuasive' | 'Keynote';

export type RankTier = 'Warmup' | 'Fluent' | 'Keynote' | 'Sovereign';

export type UserRole = 'student' | 'college_admin' | 'recruiter' | 'partner' | 'platform_admin';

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

export interface AuthSessionBootstrapResponse {
  readonly authenticated: boolean;
  readonly user: AuthUserResponse | null;
  readonly csrf_token: string | null;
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

export interface EvidenceCheckResponse {
  readonly rule_id: string;
  readonly label: string;
  readonly passed: boolean;
  readonly actual: string;
  readonly requirement: string;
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
  readonly pacing_score?: number | null;
  readonly structure_score?: number | null;
  readonly vocabulary_diversity?: number | null;
  readonly evidence_status?: 'verified' | 'needs_practice' | null;
  readonly qualifies_for_passport?: boolean | null;
  readonly evidence_checks?: readonly EvidenceCheckResponse[];
  readonly feedback_strengths?: readonly string[];
  readonly feedback_improvements?: readonly string[];
  readonly newly_earned_achievements?: readonly string[];
}

export interface SpeakerSessionDetailResponse {
  readonly session_id: string;
  readonly student_id: string;
  readonly college_id: string;
  readonly topic: string;
  readonly input_mode: string;
  readonly transcript: string;
  readonly duration_seconds: number;
  readonly word_count: number;
  readonly wpm: number;
  readonly filler_words: readonly string[];
  readonly filler_count: number;
  readonly clarity_score: number;
  readonly pacing_score: number;
  readonly structure_score: number;
  readonly vocabulary_diversity: number;
  readonly confidence_score: number;
  readonly confidence_tier: FluencyTier;
  readonly actionable_coach_tip: string;
  readonly feedback_strengths: readonly string[];
  readonly feedback_improvements: readonly string[];
  readonly evidence_status: 'verified' | 'needs_practice';
  readonly evidence_checks: readonly EvidenceCheckResponse[];
  readonly qualifies_for_passport: boolean;
  readonly stt_provider: string;
  readonly audio_sha256: string | null;
  readonly audio_mime_type: string | null;
  readonly audio_bytes: number | null;
  readonly latency_ms: number;
  readonly newly_earned_achievements: readonly string[];
  readonly created_at: string;
}

export interface SpeakerSessionListResponse {
  readonly sessions: readonly SpeakerSessionDetailResponse[];
}

export interface AchievementRecordResponse {
  readonly achievement_id: string;
  readonly rule_code: string;
  readonly title: string;
  readonly badge_label: string;
  readonly status: 'verified';
  readonly evidence_session_ids: readonly string[];
  readonly criteria_snapshot: Readonly<Record<string, unknown>>;
  readonly earned_at: string;
}

export interface AchievementCatalogItemResponse {
  readonly rule_code: string;
  readonly title: string;
  readonly badge_label: string;
  readonly description: string;
  readonly criteria_summary: string;
  readonly earned: boolean;
  readonly earned_at: string | null;
  readonly evidence_session_ids: readonly string[];
}

export interface StudentAchievementsResponse {
  readonly earned: readonly AchievementRecordResponse[];
  readonly catalog: readonly AchievementCatalogItemResponse[];
}

export interface StudentActivityItemResponse {
  readonly activity_id: string;
  readonly activity_type: string;
  readonly summary: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly created_at: string;
}

export interface StudentActivitiesResponse {
  readonly activities: readonly StudentActivityItemResponse[];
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
