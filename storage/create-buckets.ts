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

    // Verify in Insforge database
    console.log(`\n🔍 Verifying buckets in Insforge...`);
    const insforgeClient = new Client({
      host: 'localhost',
      database: 'insforge',
      user: 'postgres',
      password: 'postgres',
      port: 5432
    });

    await insforgeClient.connect();

    const verifyResult = await insforgeClient.query(`
      SELECT name, public FROM _storage_buckets ORDER BY name
    `);

    console.log(`\n📋 Buckets in Insforge (${verifyResult.rows.length}):`);
    verifyResult.rows.forEach((b: any) => {
      console.log(`   - ${b.name} (${b.public ? 'public' : 'private'})`);
    });

    await insforgeClient.end();

    console.log(`\n💡 Next steps:`);
    console.log(`   1. Run: npm run export:storage (or test with sample)`);
    console.log(`   2. Run: npm run import:storage`);

  } catch (error: any) {
    console.error('❌ Failed:', error.message);
    process.exit(1);
  } finally {
    await supabasePgClient.end();
  }
}

createBuckets();
