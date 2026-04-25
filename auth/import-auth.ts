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
  console.error('   Format: http://localhost:7130 or https://your-insforge-url.com');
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
      // Step 1: Import users into auth.users (with profile as JSONB)
      console.log('⬆️  Importing users to auth.users...');
      let usersImported = 0;

      for (const account of exportData.accounts) {
        // Build profile JSONB from the matching userProfile entry
        const profile = exportData.userProfiles.find(p => p.id === account.id);
        const profileJson = JSON.stringify({
          display_name: account.name || profile?.nickname || null,
          avatar_url: profile?.avatar_url || null,
          bio: profile?.bio || null,
          birthday: profile?.birthday || null
        });

        try {
          await executeSQL(`
            INSERT INTO auth.users (id, email, password, email_verified, profile, created_at, updated_at)
            VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
            ON CONFLICT (id) DO UPDATE SET
              email = EXCLUDED.email,
              password = EXCLUDED.password,
              email_verified = EXCLUDED.email_verified,
              profile = EXCLUDED.profile,
              updated_at = EXCLUDED.updated_at
          `, [
            account.id,
            account.email,
            account.password,  // bcrypt hash — compatible between Supabase and Insforge
            account.email_verified,
            profileJson,
            account.created_at,
            account.updated_at
          ]);
          usersImported++;
        } catch (err: any) {
          console.error(`   ❌ Failed to import user ${account.email}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${usersImported}/${exportData.accounts.length} users`);

      // Step 2: Import OAuth/identity provider connections into auth.user_providers
      console.log('⬆️  Importing provider connections to auth.user_providers...');
      let providersImported = 0;

      for (const oauth of exportData.oauthConnections) {
        try {
          await executeSQL(`
            INSERT INTO auth.user_providers (
              user_id, provider, provider_account_id, access_token, refresh_token,
              created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (provider, provider_account_id) DO UPDATE SET
              user_id = EXCLUDED.user_id,
              access_token = EXCLUDED.access_token,
              refresh_token = EXCLUDED.refresh_token,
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
          providersImported++;
        } catch (err: any) {
          console.error(`   ❌ Failed to import provider ${oauth.provider}/${oauth.provider_account_id}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${providersImported}/${exportData.oauthConnections.length} provider connections`);

      // Commit transaction
      await executeSQL('COMMIT');

      console.log('\n✅ Auth import complete!');
      console.log('\n📊 Summary:');
      console.log(`   Users (auth.users): ${usersImported}/${exportData.accounts.length}`);
      console.log(`   Providers (auth.user_providers): ${providersImported}/${exportData.oauthConnections.length}`);
      console.log('   Profiles: merged into auth.users.profile (JSONB)');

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
