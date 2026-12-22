export enum AuthProvider {
  EMAIL = 'email',
  GOOGLE = 'google',
}

// Funding enums
export enum FundingInstrument {
  EQUITY = 'Equity',
  CONVERTIBLE_FINANCING = 'Convertible Financing',
}

export enum ConvertibleInstrumentType {
  POST_MONEY_SAFE = 'Post-Money SAFE',
  PRE_MONEY_SAFE  = 'Pre-Money SAFE',
  CONVERTIBLE_NOTE = 'Convertible Note',
  KISS = 'KISS',
  ASA  = 'ASA',
}

export enum ValuationBasis {
  PRE_MONEY  = 'Pre-Money',
  POST_MONEY = 'Post-Money',
}

/** Top-level roles (a user can have many) */
export enum UserRole {
  ADMIN     = 'admin',
  STARTUP   = 'startup',
  INVESTOR  = 'investor',
  CONNECTOR = 'connector',
}

// Role “types” (used only when a role applies)
export enum StartupRoleType {
  FOUNDER = 'founder',
}

export enum InvestorRoleType {
  ANGEL = 'angel',
  SYNDICATE = 'syndicate',
  HNWI_OR_FAMILY_OFFICE = 'hnwi_or_family_office',
  VC_FUND = 'vc_fund',
}

export enum PitchSourceType {
  FILE = 'file',
  URL  = 'url',
}

export enum PitchFileType {
  PDF = 'pdf',
  PPT = 'ppt',
  PPTX = 'pptx',
  LINK = 'link',
}

export enum SyncStatus {
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
}

export enum RoundType {
  IDEA_MVP = 'idea_mvp',
  PRE_SEED = 'pre_seed',
  SEED = 'seed',
  SERIES_A = 'series_a',
  SERIES_B = 'series_b',
  SERIES_C = 'series_c',
  SERIES_D = 'series_d',
  SERIES_E = 'series_e',
}

export enum PitchDeckStatus {
  PENDING    = 'pending',     // uploaded/received, not parsed yet
  UNVERIFIED = 'unverified',  // parsed OK, waiting human verification
  VERIFIED   = 'verified',    // human verified
  FAILED     = 'failed',      // parse failure
}

export enum PipelineStage {
  NEW = 'new',
  IN_REVIEW = 'in_review',
  IN_DILIGENCE = 'in_diligence',
  FUNDING = 'funding',
  INVESTMENT = 'investment',
  CLOSED = 'closed',
  DROPPED = 'dropped',
}

export enum JobType {
  PITCH_PARSE = 'pitch_parse',
  DEAL_SCORE = 'deal_score',
  STARTUP_SUMMARY = 'startup_summary',
}

export enum JobStatus {
  PENDING = 'pending',        // created, awaiting ML accept
  QUEUED = 'queued',          // ML accepted, waiting to start
  PROCESSING = 'processing',  // running
  SUCCEEDED = 'succeeded',
  FAILED = 'failed',
  STALLED = 'stalled',        // no heartbeat beyond SLA; eligible for restart
  CANCELED = 'canceled',
}

export type JobPhase =
  | 'upload'
  | 'render'
  | 'extract'
  | 'tagging'
  | 'enrich'
  | 'score'
  | 'finalize'
  | 'other';

// Lookups useful for UI/validation
export const USER_ROLES = Object.values(UserRole);
export const STARTUP_ROLE_TYPES = Object.values(StartupRoleType);
export const INVESTOR_ROLE_TYPES = Object.values(InvestorRoleType);
export const AUTH_PROVIDERS = Object.values(AuthProvider);
export const PITCH_FILE_TYPES = Object.values(PitchFileType);
export const PITCH_SOURCE_TYPES = Object.values(PitchSourceType);
export const SYNC_STATUSES = Object.values(SyncStatus);
export const ROUND_TYPES = Object.values(RoundType);
export const PITCH_DECK_STATUSES = Object.values(PitchDeckStatus);

/** Map each role to its allowed type list (empty when none) */
export const ROLE_TYPE_MAP: Record<UserRole, readonly string[]> = {
  [UserRole.ADMIN]: [],
  [UserRole.STARTUP]: STARTUP_ROLE_TYPES,
  [UserRole.INVESTOR]: INVESTOR_ROLE_TYPES,
  [UserRole.CONNECTOR]: [],
};

