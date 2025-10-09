import * as fs from 'fs/promises';
import * as dotenv from 'dotenv';
import fetch from 'node-fetch';
import type { AuthExportData } from '../types/auth.js';

// Load environment variables
dotenv.config();

// Validate required environment variables
const INSFORGE_API_URL = process.env.INSFORGE_API_URL;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY;

if (!INSFORGE_API_URL) {
  console.error('❌ Error: INSFORGE_API_URL is required in .env file');
  console.error('   Format: http://localhost:3000 or https://your-insforge-url.com');
  process.exit(1);
}

if (!INSFORGE_API_KEY) {
  console.error('❌ Error: INSFORGE_API_KEY is required in .env file');
  console.error('   Get your API key from Insforge dashboard');
  process.exit(1);
}

/**
 * Execute raw SQL query via Insforge HTTP API
 */
async function executeSQL(query: string, params: any[] = []): Promise<any> {
  const response = await fetch(`${INSFORGE_API_URL}/api/database/advance/rawsql/unrestricted`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${INSFORGE_API_KEY}`
    },
    body: JSON.stringify({ query, params })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`SQL execution failed: ${error.message || response.statusText}`);
  }

  return response.json();
}

async function importAuth() {
  try {
    console.log('✅ Connected to Insforge API');
    console.log(`   URL: ${INSFORGE_API_URL}\n`);

    // Read export data
    const exportData: AuthExportData = JSON.parse(
      await fs.readFile('./auth/auth-export.json', 'utf-8')
    );

    console.log('📦 Loaded export data:');
    console.log(`   Total users: ${exportData.stats.totalUsers}`);
    console.log(`   OAuth connections: ${exportData.stats.oauthConnections}\n`);

    // Begin transaction
    await executeSQL('BEGIN');

    try {
      // Import into _accounts
      console.log('⬆️  Importing users to _accounts...');
      let accountsImported = 0;

      for (const account of exportData.accounts) {
        try {
          await executeSQL(`
            INSERT INTO _accounts (id, email, password, name, email_verified, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (id) DO UPDATE SET
              email = EXCLUDED.email,
              password = EXCLUDED.password,
              name = EXCLUDED.name,
              email_verified = EXCLUDED.email_verified,
              updated_at = EXCLUDED.updated_at
          `, [
            account.id,
            account.email,
            account.password,  // ← Bcrypt hash copied directly!
            account.name,
            account.email_verified,
            account.created_at,
            account.updated_at
          ]);
          accountsImported++;
        } catch (err: any) {
          console.error(`   ❌ Failed to import account ${account.email}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${accountsImported}/${exportData.accounts.length} accounts`);

      // Import into users (profiles)
      console.log('⬆️  Importing user profiles to users...');
      let profilesImported = 0;

      for (const profile of exportData.userProfiles) {
        try {
          await executeSQL(`
            INSERT INTO users (id, nickname, avatar_url, bio, birthday, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (id) DO UPDATE SET
              nickname = EXCLUDED.nickname,
              avatar_url = EXCLUDED.avatar_url,
              bio = EXCLUDED.bio,
              birthday = EXCLUDED.birthday,
              updated_at = EXCLUDED.updated_at
          `, [
            profile.id,
            profile.nickname,
            profile.avatar_url,
            profile.bio,
            profile.birthday,
            profile.created_at,
            profile.updated_at
          ]);
          profilesImported++;
        } catch (err: any) {
          console.error(`   ❌ Failed to import profile for user ${profile.id}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${profilesImported}/${exportData.userProfiles.length} profiles`);

      // Import OAuth connections
      console.log('⬆️  Importing OAuth connections to _account_providers...');
      let oauthImported = 0;

      for (const oauth of exportData.oauthConnections) {
        try {
          await executeSQL(`
            INSERT INTO _account_providers (
              user_id, provider, provider_account_id, access_token, refresh_token,
              created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (provider, provider_account_id) DO UPDATE SET
              user_id = EXCLUDED.user_id,
              updated_at = EXCLUDED.updated_at
          `, [
            oauth.user_id,
            oauth.provider,
            oauth.provider_account_id,
            oauth.access_token,
            oauth.refresh_token,
            oauth.created_at,
            oauth.updated_at
          ]);
          oauthImported++;
        } catch (err: any) {
          console.error(`   ❌ Failed to import OAuth for ${oauth.provider}/${oauth.provider_account_id}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${oauthImported}/${exportData.oauthConnections.length} OAuth connections`);

      // Commit transaction
      await executeSQL('COMMIT');

      console.log('\n✅ Import complete!');
      console.log('\n📊 Summary:');
      console.log(`   Accounts: ${accountsImported}/${exportData.accounts.length}`);
      console.log(`   Profiles: ${profilesImported}/${exportData.userProfiles.length}`);
      console.log(`   OAuth: ${oauthImported}/${exportData.oauthConnections.length}`);

    } catch (err) {
      await executeSQL('ROLLBACK');
      throw err;
    }

  } catch (error) {
    console.error('❌ Import failed:', error);
    throw error;
  }
}

importAuth();
