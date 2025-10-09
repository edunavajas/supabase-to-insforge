import { Client } from 'pg';
import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config();

const DOWNLOAD_DIR = './storage-downloads-test';

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const SUPABASE_DB_URL = process.env.SUPABASE_DB_URL!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const pgClient = new Client({
  connectionString: SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false }
});

async function testSample() {
  try {
    await pgClient.connect();
    console.log('✅ Connected to Supabase\n');

    // Get 3 sample files from different buckets
    const result = await pgClient.query(`
      SELECT
        bucket_id,
        name as key,
        metadata,
        created_at,
        owner as owner_id
      FROM storage.objects
      WHERE bucket_id IN ('generated-images', 'raw-product-images')
      ORDER BY created_at DESC
      LIMIT 3
    `);

    console.log(`🧪 Testing with ${result.rows.length} sample files:\n`);

    const manifest: any[] = [];

    for (const row of result.rows) {
      const { bucket_id, key, metadata, created_at, owner_id } = row;

      console.log(`📦 File: ${bucket_id}/${key}`);
      console.log(`   Size: ${metadata?.size || 'unknown'}`);
      console.log(`   Type: ${metadata?.mimetype || 'unknown'}`);

      try {
        // Download file
        console.log('   ⬇️  Downloading...');
        const { data, error } = await supabase.storage
          .from(bucket_id)
          .download(key);

        if (error) {
          console.error(`   ❌ Error: ${error.message}\n`);
          continue;
        }

        // Save locally
        const localPath = path.join(DOWNLOAD_DIR, bucket_id, key);
        await fs.mkdir(path.dirname(localPath), { recursive: true });

        const arrayBuffer = await data.arrayBuffer();
        await fs.writeFile(localPath, Buffer.from(arrayBuffer));

        manifest.push({
          bucket: bucket_id,
          key: key,
          localPath: localPath,
          size: metadata?.size || data.size,
          mimeType: metadata?.mimetype || data.type,
          ownerId: owner_id,
          createdAt: created_at
        });

        console.log(`   ✅ Saved to ${localPath}\n`);

      } catch (err: any) {
        console.error(`   ❌ Error: ${err.message}\n`);
      }
    }

    // Save manifest
    await fs.writeFile(
      path.join(DOWNLOAD_DIR, 'manifest.json'),
      JSON.stringify(manifest, null, 2)
    );

    console.log(`✅ Test export complete!`);
    console.log(`   Files: ${manifest.length}`);
    console.log(`   Manifest: ${DOWNLOAD_DIR}/manifest.json`);
    console.log(`\n💡 Next: Test import with these files`);

  } catch (error: any) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  } finally {
    await pgClient.end();
  }
}

testSample();
