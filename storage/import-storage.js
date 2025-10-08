import fs from 'fs/promises';
import path from 'path';
import fetch from 'node-fetch';
import { FormData, File } from 'node-fetch';
import insforgeConfig from '../insforge-config.json' assert { type: 'json' };

const DOWNLOAD_DIR = './storage-downloads';

async function importStorage() {
  try {
    // Read manifest
    const manifestPath = path.join(DOWNLOAD_DIR, 'manifest.json');
    const manifestData = await fs.readFile(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestData);

    console.log(`📦 Found ${manifest.length} files to import`);

    // Get access token - either use API key directly or login
    let accessToken;

    if (insforgeConfig.apiKey) {
      // Option 1: Use API key directly
      accessToken = insforgeConfig.apiKey;
      console.log('✅ Using API key for authentication');
    } else {
      // Option 2: Login with admin credentials
      const loginResponse = await fetch(`${insforgeConfig.url}/api/auth/admin/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: insforgeConfig.adminEmail,
          password: insforgeConfig.adminPassword
        })
      });

      const loginData = await loginResponse.json();
      accessToken = loginData.accessToken;
      console.log('✅ Admin logged in');
    }

    // Create buckets first
    const buckets = [...new Set(manifest.map(f => f.bucket))];
    for (const bucket of buckets) {
      try {
        const response = await fetch(`${insforgeConfig.url}/api/storage/buckets`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ name: bucket, public: true })
        });

        if (response.ok) {
          console.log(`✅ Created bucket: ${bucket}`);
        } else {
          const error = await response.json();
          if (error.message?.includes('already exists')) {
            console.log(`ℹ️  Bucket ${bucket} already exists`);
          } else {
            console.error(`❌ Error creating bucket ${bucket}:`, error);
          }
        }
      } catch (err) {
        console.error(`❌ Error creating bucket ${bucket}:`, err.message);
      }
    }

    // Upload files preserving their keys
    let successCount = 0;
    for (const fileInfo of manifest) {
      const { bucket, key, localPath, mimeType } = fileInfo;

      console.log(`⬆️  Uploading ${bucket}/${key}`);

      try {
        // Read file from local storage
        const fileBuffer = await fs.readFile(localPath);
        const blob = new Blob([fileBuffer], { type: mimeType });

        // Create FormData
        const formData = new FormData();
        formData.append('file', blob, path.basename(key));

        // Upload using PUT to preserve the exact key
        const uploadUrl = `${insforgeConfig.url}/api/storage/buckets/${bucket}/objects/${encodeURIComponent(key)}`;

        const uploadResponse = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
          },
          body: formData
        });

        if (uploadResponse.ok) {
          const result = await uploadResponse.json();
          console.log(`✅ Uploaded: ${result.key}`);
          successCount++;
        } else {
          const error = await uploadResponse.json();
          console.error(`❌ Upload failed for ${bucket}/${key}:`, error);
        }

      } catch (err) {
        console.error(`❌ Error uploading ${bucket}/${key}:`, err.message);
      }
    }

    console.log(`\n📋 Import complete!`);
    console.log(`   Success: ${successCount}/${manifest.length}`);

  } catch (error) {
    console.error('❌ Import failed:', error);
  }
}

importStorage();
