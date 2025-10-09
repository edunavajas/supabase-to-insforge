import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config();

const DOWNLOAD_DIR = './storage-downloads';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !SUPABASE_DB_URL) {
  console.error('❌ Error: Missing Supabase configuration in .env file');
  console.error('   Required: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_DB_URL');
  process.exit(1);
}

// Initialize Supabase client for file downloads
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// PostgreSQL client for metadata
const pgClient = new Client({
  connectionString: SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false }
});

async function exportStorage() {
  try {
    await pgClient.connect();
    console.log('✅ Connected to Supabase PostgreSQL\n');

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

    console.log(`📦 Found ${result.rows.length} files to export\n`);

    // Get buckets info
    const bucketsResult = await pgClient.query('SELECT id, name, public FROM storage.buckets');
    console.log(`📋 Buckets (${bucketsResult.rows.length}):`);
    bucketsResult.rows.forEach((b: any) => console.log(`   - ${b.name} (${b.public ? 'public' : 'private'})`));

    // Count files per bucket
    const counts = await pgClient.query(`
      SELECT bucket_id, COUNT(*) as count
      FROM storage.objects
      GROUP BY bucket_id
    `);
    console.log(`\n📊 Files per bucket:`);
    counts.rows.forEach((c: any) => console.log(`   - ${c.bucket_id}: ${c.count} files`));
    console.log('');

    // Create manifest file
    const manifest: any[] = [];
    let successCount = 0;
    let errorCount = 0;

    for (const row of result.rows) {
      const { bucket_id, key, metadata, created_at, owner_id } = row;

      console.log(`⬇️  [${successCount + errorCount + 1}/${result.rows.length}] ${bucket_id}/${key}`);

      try {
        // Download file from Supabase Storage
        const { data, error } = await supabase.storage
          .from(bucket_id)
          .download(key);

        if (error) {
          console.error(`   ❌ Error: ${error.message}`);
          errorCount++;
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

        successCount++;
        console.log(`   ✅ Saved to ${localPath}`);

      } catch (err: any) {
        console.error(`   ❌ Error: ${err.message}`);
        errorCount++;
      }
    }

    // Save manifest
    await fs.writeFile(
      path.join(DOWNLOAD_DIR, 'manifest.json'),
      JSON.stringify(manifest, null, 2)
    );

    console.log(`\n✅ Export complete!`);
    console.log(`   Success: ${successCount}/${result.rows.length}`);
    console.log(`   Errors: ${errorCount}/${result.rows.length}`);
    console.log(`   Manifest: ${DOWNLOAD_DIR}/manifest.json`);
    console.log(`\n💡 Next steps:`);
    console.log(`   1. Review manifest.json`);
    console.log(`   2. Run: npm run import:storage`);

  } catch (error: any) {
    console.error('❌ Export failed:', error.message);
    process.exit(1);
  } finally {
    await pgClient.end();
  }
}

exportStorage();
