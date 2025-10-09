/**
 * Supabase Schema Type Definitions
 * Based on Supabase auth.users and auth.identities tables
 */

export interface SupabaseUser {
  id: string; // UUID
  email: string;
  encrypted_password: string | null; // bcrypt hash: $2a$10$...
  email_confirmed_at: string | null; // ISO timestamp
  raw_user_meta_data: Record<string, any> | null; // JSONB
  raw_app_meta_data: Record<string, any> | null; // JSONB
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
  phone: string | null;
  phone_confirmed_at: string | null;
}

export interface SupabaseIdentity {
  id: string;
  user_id: string; // FK to auth.users
  provider: string; // 'google', 'github', 'facebook', etc.
  provider_id: string; // User's ID on the provider
  identity_data: Record<string, any> | null; // JSONB - provider's user profile
  last_sign_in_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SupabaseStorageObject {
  bucket_id: string;
  name: string; // The file key/path
  owner: string | null; // User ID
  created_at: string;
  updated_at: string;
  last_accessed_at: string | null;
  metadata: {
    size?: number;
    mimetype?: string;
    cacheControl?: string;
    [key: string]: any;
  } | null;
}

/**
 * Typical structure of identity_data from OAuth providers
 */
export interface OAuthIdentityData {
  sub?: string; // Provider's user ID
  name?: string; // Full name
  email?: string; // Email
  email_verified?: boolean;
  picture?: string; // Avatar URL
  avatar_url?: string; // Alternative avatar field
  given_name?: string;
  family_name?: string;
  locale?: string;
  [key: string]: any; // Provider-specific fields
}

/**
 * Typical structure of raw_user_meta_data
 */
export interface UserMetadata {
  name?: string;
  full_name?: string;
  nickname?: string;
  avatar_url?: string;
  picture?: string;
  bio?: string;
  birthday?: string; // ISO date string
  [key: string]: any;
}
