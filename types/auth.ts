/**
 * Auth Migration Type Definitions
 *
 * Maps Supabase auth export → Insforge auth schema:
 *   auth.users        — user accounts with profile as JSONB
 *   auth.user_providers — OAuth / identity provider links
 */

/**
 * Exported auth data structure
 */
export interface AuthExportData {
  exportDate: string;
  stats: {
    totalUsers: number;
    usersWithPasswords: number;
    usersWithoutPasswords: number;
    oauthConnections: number;
  };
  accounts: ExportedAccount[];
  userProfiles: ExportedUserProfile[];
  oauthConnections: ExportedOAuthConnection[];
}

/**
 * Account data — maps to Insforge auth.users
 */
export interface ExportedAccount {
  id: string;
  email: string;
  password: string | null; // bcrypt hash — directly compatible
  name: string | null;     // from raw_user_meta_data.display_name
  email_verified: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * User profile data — merged into auth.users.profile JSONB in Insforge
 * (Insforge does NOT have a separate profiles table)
 */
export interface ExportedUserProfile {
  id: string;
  nickname: string | null;
  avatar_url: string | null;
  bio: string | null;
  birthday: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * OAuth connection data — maps to Insforge auth.user_providers
 */
export interface ExportedOAuthConnection {
  user_id: string;
  provider: string;
  provider_account_id: string;
  access_token: string | null;
  refresh_token: string | null;
  created_at: string;
  updated_at: string;
}
