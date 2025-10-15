import * as fs from 'fs/promises';
import * as dotenv from 'dotenv';
import FormData from 'form-data';
import fetch from 'node-fetch';

dotenv.config();

const INSFORGE_API_URL = process.env.INSFORGE_API_URL;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY;

if (!INSFORGE_API_URL) {
  console.error('❌ Error: INSFORGE_API_URL is required in .env file');
  process.exit(1);
}

if (!INSFORGE_API_KEY) {
  console.error('❌ Error: INSFORGE_API_KEY is required in .env file');
  process.exit(1);
}

async function importDatabase() {
  try {
    console.log('🗄️  Importing database to Insforge...\n');

    // Prefer transformed file, fall back to raw dump
    let sqlFile = './database/insforge-ready.sql';
    try {
      await fs.access(sqlFile);
      console.log('   ℹ️  Using transformed SQL file');
    } catch {
      sqlFile = './database/supabase-dump.sql';
      try {
        await fs.access(sqlFile);
        console.log('   ⚠️  Using raw Supabase dump (no transformation applied)');
        console.log('   💡 Recommended: Run npm run transform:db first');
      } catch {
        console.error(`❌ Error: No SQL dump file found`);
        console.error('   Please run: npm run export:db && npm run transform:db');
        process.exit(1);
      }
    }

    // Read the SQL file
    const sqlContent = await fs.readFile(sqlFile);
    const stats = await fs.stat(sqlFile);
    const fileSizeKB = (stats.size / 1024).toFixed(2);

    console.log('📦 Preparing import...');
    console.log(`   File: ${sqlFile}`);
    console.log(`   Size: ${fileSizeKB} KB`);
    console.log(`   Target: ${INSFORGE_API_URL}\n`);

    // Create FormData with the SQL file
    const formData = new FormData();
    formData.append('file', sqlContent, {
      filename: 'supabase-dump.sql',
      contentType: 'application/sql'
    });
    formData.append('truncate', 'false'); // Don't truncate existing data

    console.log('⬆️  Uploading to Insforge...');

    // Upload using Insforge's database import endpoint
    const response = await fetch(`${INSFORGE_API_URL}/api/database/advance/import`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${INSFORGE_API_KEY}`,
        ...formData.getHeaders()
      },
      body: formData
    });

    if (!response.ok) {
      const errorText = await response.text();
      let error: any;
      try {
        error = JSON.parse(errorText);
      } catch {
        error = { message: errorText };
      }
      throw new Error(`Import failed: ${error.message || response.statusText}`);
    }

    const result: any = await response.json();

    console.log('\n✅ Database import complete!');
    console.log(`   Tables affected: ${result.tables?.length || 0}`);
    console.log(`   Rows imported: ${result.rowsImported || 0}`);

    if (result.tables && result.tables.length > 0) {
      console.log('\n📋 Imported tables:');
      result.tables.forEach((table: string) => {
        console.log(`   - ${table}`);
      });
    }

    console.log('\n💡 Next steps:');
    console.log('   1. Verify data in Insforge');
    console.log('   2. Test application functionality');

  } catch (error: any) {
    console.error('❌ Import failed:', error.message);
    process.exit(1);
  }
}

importDatabase()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Unexpected error:', error.message);
    process.exit(1);
  });
