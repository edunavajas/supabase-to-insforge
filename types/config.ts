/**
 * Configuration Type Definitions
 */

export interface SupabaseConfig {
  url: string; // https://your-project.supabase.co
  anonKey: string;
  serviceRoleKey: string;
  databasePassword: string; // PostgreSQL password
}

export interface InsforgeConfig {
  url: string; // https://your-insforge-url.com or http://localhost:3000
  apiKey?: string; // Optional: API key for authentication
  adminEmail?: string; // Optional: Admin email for login
  adminPassword?: string; // Optional: Admin password for login
  databasePassword: string; // PostgreSQL password
}
