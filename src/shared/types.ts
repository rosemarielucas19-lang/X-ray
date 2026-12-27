/** Shared domain types. Records are what is persisted in IndexedDB. */

export type SearchStatus = 'pending' | 'completed' | 'skipped';

export interface PersonInput {
  fullName: string;
  userId: string;
  issueUrl?: string;
  country?: string;
  age?: number;
}

export interface PersonRecord extends PersonInput {
  order: number;
  createdAt: number;
}

export interface JobRecord {
  id: string;
  title: string;
  description: string;
  issueUrl?: string;
  createdAt: number;
}

export interface SearchRecord {
  userId: string;
  fullName: string;
  country?: string;
  query: string;
  status: SearchStatus;
  order: number;
  updatedAt: number;
  completedAt?: number;
}

export type ProfileSource = 'context-menu' | 'paste' | 'manual';

export interface ProfileRecord {
  /** `${userId}::${slug}` so the same LinkedIn profile can be attached to different people. */
  key: string;
  userId: string;
  slug: string;
  url: string;
  source: ProfileSource;
  snippets: string[];
  /** "us" when a US location was named, "unknown" when no location was named. */
  locationStatus?: 'us' | 'unknown';
  createdAt: number;
}

/** Free text captured with no profile URL, e.g. selected text from a Google result. */
export interface EvidenceRecord {
  id?: number;
  userId: string;
  text: string;
  createdAt: number;
}

/** Records that a profile/job pair was already evaluated, so it is never analyzed twice. */
export interface EvaluationRecord {
  /** Pair key: `${userId}::${slug}::${jobId}`. */
  key: string;
  userId: string;
  evidenceHash: string;
  relevant: boolean;
  score: number;
  updatedAt: number;
}

export interface MatchRecord {
  /** Same pair key as the evaluation; unique, which prevents duplicate result rows. */
  key: string;
  userId: string;
  fullName: string;
  linkedinUrl: string;
  slug: string;
  jobId: string;
  jobTitle: string;
  /** Integer 0-100. */
  score: number;
  matchedQualifications: string[];
  missingQualifications: string[];
  method: string;
  createdAt: number;
  /** Set once the row has been appended to Google Sheets, so it is never exported twice. */
  sheetsExportedAt?: number;
}

export interface QualificationResult {
  relevant: boolean;
  /** Fraction 0-1 of job qualifications evidenced in the profile. */
  score: number;
  requirements: string[];
  matched: string[];
  missing: string[];
  method: string;
}

export interface ProgressSummary {
  total: number;
  pending: number;
  completed: number;
  skipped: number;
}
