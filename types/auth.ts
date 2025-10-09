/**
 * Auth Migration Type Definitions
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
 * Account data for Insforge _accounts table
 */
export interface ExportedAccount {
  id: string;
  email: string;
  password: string | null; // bcrypt hash
  name: string | null;
  email_verified: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * User profile data for Insforge users table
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
 * OAuth connection data for Insforge _oauth_connections table
 */
export interface ExportedOAuthConnection {
  user_id: string;
  provider: string; // Will map to provider_id in Insforge
  provider_account_id: string;
  access_token: string | null;
  refresh_token: string | null;
  created_at: string;
  updated_at: string;
}
