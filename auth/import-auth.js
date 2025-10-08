import { Client } from 'pg';
import fs from 'fs/promises';
import insforgeConfig from '../insforge-config.json' assert { type: 'json' };

// PostgreSQL client for Insforge
const insforgeDB = new Client({
  // Parse Insforge URL to get host
  host: new URL(insforgeConfig.url).hostname,
  database: 'insforge',  // Default Insforge database name
  user: 'postgres',
  password: insforgeConfig.databasePassword,
  port: 5432
});

async function importAuth() {
  try {
    await insforgeDB.connect();
    console.log('✅ Connected to Insforge PostgreSQL\n');

    // Read export data
    const exportData = JSON.parse(
      await fs.readFile('./auth/auth-export.json', 'utf-8')
    );

    console.log('📦 Loaded export data:');
    console.log(`   Total users: ${exportData.stats.totalUsers}`);
    console.log(`   OAuth connections: ${exportData.stats.oauthConnections}\n`);

    // Begin transaction
    await insforgeDB.query('BEGIN');

    try {
      // Import into _accounts
      console.log('⬆️  Importing users to _accounts...');
      let accountsImported = 0;

      for (const account of exportData.accounts) {
        try {
          await insforgeDB.query(`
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
        } catch (err) {
          console.error(`   ❌ Failed to import account ${account.email}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${accountsImported}/${exportData.accounts.length} accounts`);

      // Import into users (profiles)
      console.log('⬆️  Importing user profiles to users...');
      let profilesImported = 0;

      for (const profile of exportData.userProfiles) {
        try {
          await insforgeDB.query(`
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
        } catch (err) {
          console.error(`   ❌ Failed to import profile for user ${profile.id}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${profilesImported}/${exportData.userProfiles.length} profiles`);

      // Import OAuth connections
      console.log('⬆️  Importing OAuth connections to _oauth_connections...');
      let oauthImported = 0;

      for (const oauth of exportData.oauthConnections) {
        try {
          await insforgeDB.query(`
            INSERT INTO _oauth_connections (
              user_id, provider, provider_account_id, access_token, refresh_token,
              provider_data, created_at, updated_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            ON CONFLICT (provider, provider_account_id) DO UPDATE SET
              user_id = EXCLUDED.user_id,
              provider_data = EXCLUDED.provider_data,
              updated_at = EXCLUDED.updated_at
          `, [
            oauth.user_id,
            oauth.provider,
            oauth.provider_account_id,
            oauth.access_token,
            oauth.refresh_token,
            JSON.stringify(oauth.provider_data),
            oauth.created_at,
            oauth.updated_at
          ]);
          oauthImported++;
        } catch (err) {
          console.error(`   ❌ Failed to import OAuth for ${oauth.provider}/${oauth.provider_account_id}:`, err.message);
        }
      }

      console.log(`   ✅ Imported ${oauthImported}/${exportData.oauthConnections.length} OAuth connections`);

      // Commit transaction
      await insforgeDB.query('COMMIT');

      console.log('\n✅ Import complete!');
      console.log('\n📊 Summary:');
      console.log(`   Accounts: ${accountsImported}/${exportData.accounts.length}`);
      console.log(`   Profiles: ${profilesImported}/${exportData.userProfiles.length}`);
      console.log(`   OAuth: ${oauthImported}/${exportData.oauthConnections.length}`);

    } catch (err) {
      await insforgeDB.query('ROLLBACK');
      throw err;
    }

  } catch (error) {
    console.error('❌ Import failed:', error);
    throw error;
  } finally {
    await insforgeDB.end();
  }
}

importAuth();
