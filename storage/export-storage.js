import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';
import fs from 'fs/promises';
import path from 'path';
import supabaseConfig from '../supabase-config.json' assert { type: 'json' };

const DOWNLOAD_DIR = './storage-downloads';

// Initialize Supabase client for file downloads
const supabase = createClient(
  supabaseConfig.url,
  supabaseConfig.serviceRoleKey
);

// PostgreSQL client for metadata
const pgClient = new Client({
  host: supabaseConfig.url.replace('https://', '').replace('.supabase.co', '') + '.supabase.co',
  database: 'postgres',
  user: 'postgres',
  password: supabaseConfig.databasePassword, // You need to add this!
  port: 5432,
  ssl: { rejectUnauthorized: false }
});

async function exportStorage() {
  try {
    await pgClient.connect();
    console.log('✅ Connected to Supabase PostgreSQL');

    // Get all storage objects with their keys
    const result = await pgClient.query(`
      SELECT
        bucket_id,
        name as key,
        metadata,
        created_at,
        updated_at,
        owner as owner_id
      FROM storage.objects
      ORDER BY bucket_id, name
    `);

    console.log(`📦 Found ${result.rows.length} files to export`);

    // Create manifest file
    const manifest = [];

    for (const row of result.rows) {
      const { bucket_id, key, metadata, created_at, owner_id } = row;

      console.log(`⬇️  Downloading ${bucket_id}/${key}`);

      try {
        // Download file from Supabase Storage
        const { data, error } = await supabase.storage
          .from(bucket_id)
          .download(key);

        if (error) {
          console.error(`❌ Error downloading ${bucket_id}/${key}:`, error.message);
          continue;
        }

        // Save file locally, preserving directory structure
        const localPath = path.join(DOWNLOAD_DIR, bucket_id, key);
        await fs.mkdir(path.dirname(localPath), { recursive: true });

        const arrayBuffer = await data.arrayBuffer();
        await fs.writeFile(localPath, Buffer.from(arrayBuffer));

        // Add to manifest
        manifest.push({
          bucket: bucket_id,
          key: key,  // ← This preserves the original path!
          localPath: localPath,
          size: metadata?.size || data.size,
          mimeType: metadata?.mimetype || data.type,
          ownerId: owner_id,
          createdAt: created_at
        });

        console.log(`✅ Saved to ${localPath}`);

      } catch (err) {
        console.error(`❌ Error processing ${bucket_id}/${key}:`, err.message);
      }
    }

    // Save manifest
    await fs.writeFile(
      path.join(DOWNLOAD_DIR, 'manifest.json'),
      JSON.stringify(manifest, null, 2)
    );

    console.log(`\n📋 Export complete!`);
    console.log(`   Files: ${manifest.length}`);
    console.log(`   Manifest: ${DOWNLOAD_DIR}/manifest.json`);

  } catch (error) {
    console.error('❌ Export failed:', error);
  } finally {
    await pgClient.end();
  }
}

exportStorage();
