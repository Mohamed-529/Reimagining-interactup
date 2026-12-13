import type { AuthUserResponse } from '../types/passport';
import type { AuthModalMode } from '../components/auth/AuthModal';
export const goals = [
  'Communication',
  'Leadership',
  'Industry',
  'Entrepreneurship',
  'Competitions',
  'Community',
] as const;
export const audiences = ['Students', 'Founders', 'Professionals', 'Everyone'] as const;
export type Goal = (typeof goals)[number];
export interface Member {
  user: AuthUserResponse | null;
  signIn: (mode: AuthModalMode, message?: string) => void;
  checking: boolean;
}
export interface Programme {
  slug: string;
  title: string;
  goal: Goal;
  audience: (typeof audiences)[number];
  format: string;
  location: string;
  summary: string;
  eligibility: string;
  deadline: string | null;
  status: 'draft' | 'published' | 'expired';
  intake: 'interest' | 'application' | 'information';
  version: number;
}
export const organisations = ['College', 'Company', 'Brand'] as const;
export const objectives = ['Build skills', 'Engage a campus', 'Test an idea', 'Find talent'] as const;
export const pathways = ['Campus chapter', 'Workshop', 'Live project', 'Competition', 'Research'] as const;
export interface Brief {
  organisation_type: (typeof organisations)[number];
  organisation: string;
  objective: (typeof objectives)[number];
  pathway: (typeof pathways)[number];
  audience: string;
  region: string;
  requirements: string;
  contact: string;
  email: string;
}
export interface Submission {
  consent: boolean;
  website: string;
}
export interface Application extends Submission {
  version: number;
  motivation: string;
}
export type Stage = 'submitted' | 'reviewing' | 'contacted' | 'accepted' | 'declined' | 'closed';
export interface Receipt {
  reference: string;
  status: Stage;
  created_at: string;
}
export interface Case extends Receipt {
  history: { status: Stage; at: string; actor?: string }[];
}
export interface Journey extends Case {
  title: string;
  slug: string;
  intake: Programme['intake'];
}
export type RecordItem = (
  (Case & Brief & { kind: 'enquiry' }) | (Journey & { kind: 'application'; alias: string; motivation: string })
) & { actions: Stage[]; consent_at: string };
