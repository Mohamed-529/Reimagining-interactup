import type { Goal, organisations } from '../network/types';
export interface Org {
  org: string;
  name: string;
  kind: (typeof organisations)[number];
  active: boolean;
  level: 'owner' | 'member' | null;
}
export interface Person {
  account: string;
  alias: string;
  level: 'owner' | 'member';
  active: boolean;
}
export interface Participant {
  reference: string;
  alias: string;
  status: 'submitted' | 'accepted' | 'declined';
  present: boolean;
  completed: string | null;
  credential: string | null;
  rating: number | null;
  feedback: string | null;
  motivation: string | null;
}
export interface Plan {
  title: string;
  summary: string;
  goal: Goal;
  location: string;
  eligibility: string;
  deadline: string;
  starts: string;
}
export interface Case {
  org: string;
  reference: string;
  phase:
    | 'submitted'
    | 'reviewing'
    | 'endorsed'
    | 'approved'
    | 'draft'
    | 'published'
    | 'running'
    | 'closed'
    | 'declined';
  version: number;
  subject: string;
  scope: string;
  brief: string;
  timeline: { at: string; label: string; author: string; text: string | null }[];
  plan: Plan | null;
  people: Participant[];
}
export type Ticket = Pick<Case, 'org' | 'reference' | 'version' | 'phase'> &
  Pick<Plan, 'title' | 'starts'> & { participant: Participant };
export interface Result {
  reference: string;
  version: number;
  code?: string;
  qr?: string;
  expires?: string;
}
export interface Metrics {
  enquiries: number;
  converted: number;
  active_partners: number;
  applications: number;
  accepted: number;
  attended: number;
  completed: number;
  closed: number;
  responses: number;
  rating: number | null;
}
export interface Alert {
  key: string;
  title: string;
  at: string;
  delivery: string;
  read: boolean;
}
export interface Preferences {
  email: boolean;
  inbox: boolean;
}
export interface Certificate {
  title: string;
  recipient: string;
  issuer: string;
  awarded: string;
  credential: string;
}
