import { Client } from 'pg';
import * as fs from 'fs/promises';
import * as dotenv from 'dotenv';
import type { AuthExportData, ExportedAccount, ExportedUserProfile, ExportedOAuthConnection } from '../types/auth.js';

// Load environment variables
dotenv.config();

// Validate required environment variables
const SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;
if (!SUPABASE_DB_URL) {
  console.error('❌ Error: SUPABASE_DB_URL is required in .env file');
  console.error('   Format: postgresql://postgres:password@host:port/postgres');
  console.error('   Example: postgresql://postgres:postgres@127.0.0.1:54322/postgres');
  process.exit(1);
}

// Parse connection string
const connectionUrl = new URL(SUPABASE_DB_URL);
const supabaseDB = new Client({
  host: connectionUrl.hostname,
  database: connectionUrl.pathname.slice(1) || 'postgres',
  user: connectionUrl.username || 'postgres',
  password: connectionUrl.password,
  port: parseInt(connectionUrl.port) || 5432,
  ssl: connectionUrl.hostname.includes('supabase.co')
    ? { rejectUnauthorized: false }
    : false
});

async function exportAuth() {
  try {
    await supabaseDB.connect();
    console.log('✅ Connected to Supabase PostgreSQL');
    console.log(`   Host: ${connectionUrl.hostname}`);
    console.log(`   Port: ${connectionUrl.port || 5432}`);
    console.log(`   Database: ${connectionUrl.pathname.slice(1) || 'postgres'}\n`);

    // Export users
    console.log('📦 Exporting auth.users...');
    const usersResult = await supabaseDB.query(`
      SELECT
        id,
        email,
        encrypted_password,
        confirmed_at,
        raw_user_meta_data,
        raw_app_meta_data,
        created_at,
        updated_at
      FROM auth.users
      ORDER BY created_at
    `);

    console.log(`   Found ${usersResult.rows.length} users`);

    // Export OAuth identities (optional - may not exist in all Supabase setups)
    console.log('📦 Exporting auth.identities...');
    let identitiesResult;
    try {
      identitiesResult = await supabaseDB.query(`
        SELECT
          id,
          user_id,
          provider,
          provider_id,
          identity_data,
          last_sign_in_at,
          created_at,
          updated_at
        FROM auth.identities
        ORDER BY created_at
      `);
      console.log(`   Found ${identitiesResult.rows.length} OAuth connections\n`);
    } catch (err: any) {
      if (err.code === '42P01') {
        // Table doesn't exist
        console.log(`   ℹ️  auth.identities table not found (skipping OAuth)\n`);
        identitiesResult = { rows: [] };
      } else {
        throw err;
      }
    }

    // Transform data for Insforge
    const accounts: ExportedAccount[] = [];
    const userProfiles: ExportedUserProfile[] = [];
    const oauthConnections: ExportedOAuthConnection[] = [];

    for (const user of usersResult.rows) {
      const metadata = user.raw_user_meta_data || {};

      // Prepare _accounts record
      accounts.push({
        id: user.id,
        email: user.email,
        password: user.encrypted_password || null,  // Keep bcrypt hash as-is
        name: metadata.name || metadata.full_name || null,
        email_verified: user.confirmed_at !== null,
        created_at: user.created_at,
        updated_at: user.updated_at
      });

      // Prepare users (profile) record
      userProfiles.push({
        id: user.id,
        nickname: metadata.nickname || metadata.name || null,
        avatar_url: metadata.avatar_url || metadata.picture || null,
        bio: metadata.bio || null,
        birthday: metadata.birthday || null,
        created_at: user.created_at,
        updated_at: user.updated_at
      });
    }

    // Transform OAuth identities from auth.identities table
    for (const identity of identitiesResult.rows) {
      const identityData = identity.identity_data || {};

      oauthConnections.push({
        user_id: identity.user_id,
        provider: identity.provider,
        provider_account_id: identity.provider_id,
        access_token: null,  // Not available from Supabase export
        refresh_token: null,  // Not available from Supabase export
        created_at: identity.created_at,
        updated_at: identity.updated_at
      });

      // If user profile is missing data, extract from OAuth identity_data
      const profileIndex = userProfiles.findIndex(p => p.id === identity.user_id);
      if (profileIndex !== -1) {
        const profile = userProfiles[profileIndex];
        if (!profile.nickname && identityData.name) {
          profile.nickname = identityData.name;
        }
        if (!profile.avatar_url && (identityData.picture || identityData.avatar_url)) {
          profile.avatar_url = identityData.picture || identityData.avatar_url;
        }
      }
    }

    // Fallback: Extract OAuth connections from raw_user_meta_data if auth.identities doesn't exist
    if (identitiesResult.rows.length === 0) {
      console.log('ℹ️  Checking for OAuth data in user metadata...');
      for (const user of usersResult.rows) {
        const metadata = user.raw_user_meta_data || {};

        // If user has no password and has provider info in metadata
        if (!user.encrypted_password && metadata.provider && metadata.provider_id) {
          oauthConnections.push({
            user_id: user.id,
            provider: metadata.provider,
            provider_account_id: metadata.provider_id,
            access_token: null,
            refresh_token: null,
            created_at: user.created_at,
            updated_at: user.updated_at
          });
          console.log(`   ✅ Found ${metadata.provider} connection for ${user.email}`);
        }
      }
    }

    // Create export data
    const exportData: AuthExportData = {
      exportDate: new Date().toISOString(),
      stats: {
        totalUsers: accounts.length,
        usersWithPasswords: accounts.filter(u => u.password).length,
        usersWithoutPasswords: accounts.filter(u => !u.password).length,
        oauthConnections: oauthConnections.length
      },
      accounts,
      userProfiles,
      oauthConnections
    };

    // Save to file
    await fs.writeFile(
      './auth/auth-export.json',
      JSON.stringify(exportData, null, 2)
    );

    console.log('✅ Export complete!');
    console.log('\n📊 Statistics:');
    console.log(`   Total users: ${exportData.stats.totalUsers}`);
    console.log(`   Users with passwords: ${exportData.stats.usersWithPasswords}`);
    console.log(`   OAuth-only users: ${exportData.stats.usersWithoutPasswords}`);
    console.log(`   OAuth connections: ${exportData.stats.oauthConnections}`);
    console.log('\n📄 Saved to: ./auth/auth-export.json');

  } catch (error) {
    console.error('❌ Export failed:', error);
    throw error;
  } finally {
    await supabaseDB.end();
  }
}

exportAuth();
