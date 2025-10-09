/**
 * Insforge Schema Type Definitions
 * Based on actual database inspection (see ACTUAL-SCHEMA.md)
 */

export interface InsforgeAccount {
  id: string; // UUID
  email: string;
  password: string | null; // bcrypt hash: $2b$10$... (NULL for OAuth-only users)
  name: string | null;
  email_verified: boolean;
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface InsforgeUserProfile {
  id: string; // UUID - FK to _accounts(id)
  nickname: string | null;
  avatar_url: string | null;
  bio: string | null;
  birthday: string | null; // ISO date string (DATE type)
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface InsforgeOAuthConnection {
  id: string; // UUID
  user_id: string; // FK to _accounts(id)
  provider_id: string; // 'google', 'github', 'facebook', etc.
  provider_account_id: string; // User's ID on the provider
  access_token: string | null; // OAuth access token
  refresh_token: string | null; // OAuth refresh token
  created_at: string; // ISO timestamp
  updated_at: string; // ISO timestamp
}

export interface InsforgeStorageFile {
  bucket: string;
  key: string; // File path: 'avatars/user123/profile.jpg'
  size: number; // File size in bytes
  mime_type: string | null; // 'image/jpeg', 'video/mp4', etc.
  uploaded_at: string; // ISO timestamp
}

export interface InsforgeStorageBucket {
  name: string;
  public: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Database query result for table data migration
 */
export interface TableRow {
  [column: string]: any;
}

export interface TableSchema {
  column_name: string;
  data_type: string;
  is_nullable: string; // 'YES' | 'NO'
  column_default: string | null;
}
