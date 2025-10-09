import * as fs from 'fs/promises';
import * as path from 'path';
import fetch from 'node-fetch';
import FormData from 'form-data';
import * as dotenv from 'dotenv';

dotenv.config();

const DOWNLOAD_DIR = './storage-downloads-test';
const INSFORGE_API_URL = process.env.INSFORGE_API_URL!;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY!;

function encodeStorageKey(key: string): string {
  return key.split('/').map(segment => encodeURIComponent(segment)).join('/');
}

async function testImport() {
  try {
    const manifestPath = path.join(DOWNLOAD_DIR, 'manifest.json');
    const manifestData = await fs.readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestData);

    console.log(`🧪 Testing import of ${manifest.length} files\n`);

    // Create bucket
    console.log('📦 Creating test bucket...');
    const bucketResponse = await fetch(`${INSFORGE_API_URL}/api/storage/buckets`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${INSFORGE_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name: 'raw-product-images', public: true })
    });

    if (bucketResponse.ok) {
      console.log('   ✅ Created bucket\n');
    } else {
      const error: any = await bucketResponse.json();
      if (error.message?.includes('already exists')) {
        console.log('   ℹ️  Bucket already exists\n');
      } else {
        console.error('   ❌ Error:', error.message);
      }
    }

    // Upload files
    for (const fileInfo of manifest) {
      const { bucket, key, localPath, mimeType } = fileInfo;

      console.log(`⬆️  Uploading: ${bucket}/${key}`);
      console.log(`   Original path has ${(key.match(/\//g) || []).length} slashes`);

      const fileBuffer = await fs.readFile(localPath);
      const formData = new FormData();
      formData.append('file', fileBuffer, {
        filename: path.basename(key),
        contentType: mimeType
      });

      const encodedKey = encodeStorageKey(key);
      const uploadUrl = `${INSFORGE_API_URL}/api/storage/buckets/${bucket}/objects/${encodedKey}`;

      console.log(`   URL: ${uploadUrl}`);

      const uploadResponse = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${INSFORGE_API_KEY}`,
          ...formData.getHeaders()
        },
        body: formData
      });

      if (uploadResponse.ok) {
        const result: any = await uploadResponse.json();
        console.log(`   ✅ Uploaded successfully`);
        console.log(`   Result key: ${result.key}`);
        console.log(`   Result URL: ${result.url}`);

        if (result.key === key) {
          console.log(`   ✅ KEY PRESERVED CORRECTLY!\n`);
        } else {
          console.log(`   ❌ KEY MISMATCH!`);
          console.log(`      Expected: ${key}`);
          console.log(`      Got: ${result.key}\n`);
        }
      } else {
        const error: any = await uploadResponse.json();
        console.error(`   ❌ Upload failed:`, error);
      }
    }

    // Verify in database
    console.log('\n🔍 Verifying in Insforge database...');
    const { Client } = await import('pg');
    const pgClient = new Client({
      host: 'localhost',
      database: 'insforge',
      user: 'postgres',
      password: 'postgres',
      port: 5432
    });

    await pgClient.connect();

    const dbResult = await pgClient.query(`
      SELECT bucket, key, size, mime_type
      FROM _storage
      WHERE bucket = 'raw-product-images'
      ORDER BY created_at DESC
      LIMIT 3
    `);

    console.log(`\n📋 Database entries (${dbResult.rows.length}):`);
    dbResult.rows.forEach((row: any) => {
      console.log(`   - ${row.bucket}/${row.key}`);
      console.log(`     Size: ${row.size}, Type: ${row.mime_type}`);
    });

    await pgClient.end();

    console.log('\n✅ Test complete!');

  } catch (error: any) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

testImport();
