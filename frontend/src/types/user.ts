// src/types/user.ts
export type AuthProvider = 'email' | 'google';

export enum UserRole {
  ADMIN = 'admin',
  STARTUP = 'startup',
  INVESTOR = 'investor',
  CONNECTOR = 'connector',
}

export type StartupRoleType = 'founder';
export type InvestorRoleType = 'angel' | 'syndicate' | 'hnwi_or_family_office' | 'vc_fund';

export type RoleTypesJson = Partial<Record<UserRole, string[]>>;

export interface User {
  id: string;
  first_name: string;
  last_name: string;
  email: string;
  password?: string | null;
  is_email_verified: boolean;
  user_linkedin?: string | null;
  user_avatar?: string | null;
  user_bio?: string | null;
  onboarding_completed?: boolean

  organization_name?: string | null;
  organization_linkedin?: string | null;
  organization_website?: string | null;

  auth_provider: AuthProvider;
  roles: UserRole[];
  role_types: RoleTypesJson;
  profile_metadata: Record<string, any>;
  is_fundraising_next_round?: boolean | null;

  created_at: string;
  updated_at: string;
}


export type SignupOnboardingDto = {
  first_name?: string;
  last_name?: string;

  user_linkedin?: string;
  organization_name?: string;
  organization_linkedin?: string;
  organization_website?: string;

  roles?: UserRole[];
  role_types?: Partial<Record<UserRole, string[]>>;

  profile_metadata?: Record<string, any>;
  is_fundraising_next_round?: boolean;
};