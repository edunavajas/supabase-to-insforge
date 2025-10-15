import { Client } from 'pg';
import fetch from 'node-fetch';
import * as dotenv from 'dotenv';

dotenv.config();

const SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;
const INSFORGE_API_URL = process.env.INSFORGE_API_URL;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY;

if (!SUPABASE_DB_URL || !INSFORGE_API_URL || !INSFORGE_API_KEY) {
  console.error('❌ Error: Missing configuration in .env file');
  process.exit(1);
}

// Supabase PostgreSQL client
const supabasePgClient = new Client({
  connectionString: SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: false }
});

async function createBuckets() {
  try {
    await supabasePgClient.connect();
    console.log('✅ Connected to Supabase PostgreSQL\n');

    // Get all buckets from Supabase
    const result = await supabasePgClient.query(`
      SELECT id, name, public, created_at
      FROM storage.buckets
      ORDER BY name
    `);

    console.log(`📦 Found ${result.rows.length} buckets in Supabase:\n`);

    let successCount = 0;
    let alreadyExistCount = 0;
    let errorCount = 0;

    for (const bucket of result.rows) {
      const { name, public: isPublic } = bucket;

      console.log(`📋 Creating bucket: ${name} (${isPublic ? 'public' : 'private'})`);

      try {
        const response = await fetch(`${INSFORGE_API_URL}/api/storage/buckets`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${INSFORGE_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            bucketName: name,
            public: isPublic
          })
        });

        if (response.ok) {
          const result: any = await response.json();
          console.log(`   ✅ Created successfully\n`);
          successCount++;
        } else {
          const error: any = await response.json();

          if (error.message?.includes('already exists') || error.statusCode === 409) {
            console.log(`   ℹ️  Already exists\n`);
            alreadyExistCount++;
          } else {
            console.error(`   ❌ Error: ${error.message || error.error}\n`);
            errorCount++;
          }
        }
      } catch (err: any) {
        console.error(`   ❌ Error: ${err.message}\n`);
        errorCount++;
      }
    }

    console.log(`✅ Bucket creation complete!`);
    console.log(`   Created: ${successCount}`);
    console.log(`   Already existed: ${alreadyExistCount}`);
    console.log(`   Errors: ${errorCount}`);
    console.log(`   Total: ${result.rows.length}`);

    // Verify in Insforge via API
    console.log(`\n🔍 Verifying buckets in Insforge...`);
    try {
      const verifyResponse = await fetch(`${INSFORGE_API_URL}/api/storage/buckets`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${INSFORGE_API_KEY}`
        }
      });

      if (verifyResponse.ok) {
        const buckets: any = await verifyResponse.json();
        console.log(`\n📋 Buckets in Insforge (${buckets.length || 0}):`);
        if (Array.isArray(buckets)) {
          buckets.forEach((b: any) => {
            console.log(`   - ${b.name || b.bucketName} (${b.public ? 'public' : 'private'})`);
          });
        }
      } else {
        console.log(`   ⚠️  Could not verify (API returned ${verifyResponse.status})`);
      }
    } catch (err: any) {
      console.log(`   ⚠️  Verification skipped: ${err.message}`);
    }

    console.log(`\n💡 Next steps:`);
    console.log(`   1. Run: npm run export:storage (or test with sample)`);
    console.log(`   2. Run: npm run import:storage`);

  } catch (error: any) {
    console.error('❌ Failed:', error.message);
    await supabasePgClient.end();
    process.exit(1);
  } finally {
    await supabasePgClient.end();
  }
}

createBuckets()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Unexpected error:', error.message);
    process.exit(1);
  });
