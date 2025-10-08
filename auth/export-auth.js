import { Client } from 'pg';
import fs from 'fs/promises';
import supabaseConfig from '../supabase-config.json' assert { type: 'json' };

// PostgreSQL client for Supabase
const supabaseDB = new Client({
  host: supabaseConfig.url.replace('https://', '').replace('.supabase.co', '') + '.supabase.co',
  database: 'postgres',
  user: 'postgres',
  password: supabaseConfig.databasePassword,
  port: 5432,
  ssl: { rejectUnauthorized: false }
});

async function exportAuth() {
  try {
    await supabaseDB.connect();
    console.log('✅ Connected to Supabase PostgreSQL\n');

    // Export users (auth + profile data)
    console.log('📦 Exporting auth.users...');
    const usersResult = await supabaseDB.query(`
      SELECT
        id,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_user_meta_data,
        raw_app_meta_data,
        created_at,
        updated_at,
        phone,
        phone_confirmed_at
      FROM auth.users
      ORDER BY created_at
    `);

    console.log(`   Found ${usersResult.rows.length} users`);

    // Export OAuth identities
    console.log('📦 Exporting auth.identities...');
    const identitiesResult = await supabaseDB.query(`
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

    // Transform data for Insforge
    const accounts = [];
    const userProfiles = [];
    const oauthConnections = [];

    for (const user of usersResult.rows) {
      const metadata = user.raw_user_meta_data || {};

      // Prepare _accounts record
      accounts.push({
        id: user.id,
        email: user.email,
        password: user.encrypted_password || null,  // Keep bcrypt hash as-is
        name: metadata.name || metadata.full_name || null,
        email_verified: user.email_confirmed_at !== null,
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

    // Transform OAuth identities
    for (const identity of identitiesResult.rows) {
      oauthConnections.push({
        user_id: identity.user_id,
        provider: identity.provider,
        provider_account_id: identity.provider_id,
        provider_data: identity.identity_data,
        created_at: identity.created_at,
        updated_at: identity.updated_at,
        // Note: access_token and refresh_token not available from Supabase export
        access_token: null,
        refresh_token: null
      });
    }

    // Create export data
    const exportData = {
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
