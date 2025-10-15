import * as fs from 'fs/promises';
import * as path from 'path';
import fetch from 'node-fetch';
import FormData from 'form-data';
import * as dotenv from 'dotenv';

dotenv.config();

const DOWNLOAD_DIR = './storage-downloads';

const INSFORGE_API_URL = process.env.INSFORGE_API_URL;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY;

if (!INSFORGE_API_URL || !INSFORGE_API_KEY) {
  console.error('❌ Error: Missing Insforge configuration in .env file');
  console.error('   Required: INSFORGE_API_URL, INSFORGE_API_KEY');
  process.exit(1);
}

/**
 * Encode storage key for URL - encode each path segment separately
 * Example: "user123/photos/image.jpg" → "user123/photos/image.jpg" (slashes preserved)
 *          "file name.jpg" → "file%20name.jpg" (spaces encoded)
 */
function encodeStorageKey(key: string): string {
  return key.split('/').map(segment => encodeURIComponent(segment)).join('/');
}

async function importStorage() {
  try {
    // Read manifest
    const manifestPath = path.join(DOWNLOAD_DIR, 'manifest.json');
    const manifestData = await fs.readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestData);

    console.log(`📦 Found ${manifest.length} files to import\n`);

    // Verify buckets exist
    const buckets = [...new Set(manifest.map((f: any) => f.bucket))];
    console.log(`📋 Verifying ${buckets.length} buckets exist...`);

    for (const bucket of buckets) {
      try {
        const response = await fetch(`${INSFORGE_API_URL}/api/storage/buckets`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${INSFORGE_API_KEY}`
          }
        });

        if (response.ok) {
          const existingBuckets: any = await response.json();
          const bucketExists = Array.isArray(existingBuckets) &&
            existingBuckets.some((b: any) => (b.name || b.bucketName) === bucket);

          if (bucketExists) {
            console.log(`   ✅ Bucket ${bucket} exists`);
          } else {
            console.error(`   ❌ Bucket ${bucket} not found - please run: npm run create:buckets`);
            process.exit(1);
          }
        } else {
          console.error(`   ❌ Could not verify buckets (API returned ${response.status})`);
        }
      } catch (err: any) {
        console.error(`   ❌ Error verifying bucket ${bucket}:`, err.message);
      }
    }

    console.log('');

    // Upload files preserving their keys
    let successCount = 0;
    let errorCount = 0;

    for (const fileInfo of manifest) {
      const { bucket, key, localPath, mimeType } = fileInfo;

      console.log(`⬆️  [${successCount + errorCount + 1}/${manifest.length}] ${bucket}/${key}`);

      try {
        // Read file from local storage
        const fileBuffer = await fs.readFile(localPath);

        // Create FormData
        const formData = new FormData();
        formData.append('file', fileBuffer, {
          filename: path.basename(key),
          contentType: mimeType || 'application/octet-stream'
        });

        // Upload using PUT to preserve the exact key
        // IMPORTANT: Encode path segments separately to preserve slashes
        const encodedKey = encodeStorageKey(key);
        const uploadUrl = `${INSFORGE_API_URL}/api/storage/buckets/${bucket}/objects/${encodedKey}`;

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
          console.log(`   ✅ Uploaded: ${result.key}`);

          // Verify key was preserved
          if (result.key !== key) {
            console.warn(`   ⚠️  WARNING: Key mismatch! Expected "${key}", got "${result.key}"`);
          }

          successCount++;
        } else {
          const error: any = await uploadResponse.json();
          console.error(`   ❌ Upload failed: ${error.message || uploadResponse.statusText}`);
          errorCount++;
        }

      } catch (err: any) {
        console.error(`   ❌ Error: ${err.message}`);
        errorCount++;
      }
    }

    console.log(`\n✅ Import complete!`);
    console.log(`   Success: ${successCount}/${manifest.length}`);
    console.log(`   Errors: ${errorCount}/${manifest.length}`);

    if (successCount > 0) {
      console.log(`\n💡 Next steps:`);
      console.log(`   1. Verify files in Insforge storage`);
      console.log(`   2. Run: npm run update:storage-urls (to update database URLs)`);
    }

  } catch (error: any) {
    console.error('❌ Import failed:', error.message);
    process.exit(1);
  }
}

importStorage()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Unexpected error:', error.message);
    process.exit(1);
  });
