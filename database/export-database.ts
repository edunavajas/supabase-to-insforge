import { execSync } from 'child_process';
import * as fs from 'fs/promises';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config();

const SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;
if (!SUPABASE_DB_URL) {
  console.error('❌ Error: SUPABASE_DB_URL is required in .env file');
  process.exit(1);
}

async function exportDatabase() {
  try {
    console.log('🗄️  Exporting complete database from Supabase...\n');

    const outputFile = './database/supabase-dump.sql';
    const timestamp = new Date().toISOString();

    console.log('📦 Running pg_dump...');
    console.log(`   Source: ${SUPABASE_DB_URL.split('@')[1]?.split('/')[0] || 'Supabase'}`);
    console.log(`   Output: ${outputFile}\n`);

    // Use pg_dump to export the database (works with local and remote)
    // Exclude auth schema (already migrated) and storage schema (handled separately)
    // No --clean or --if-exists flags - this is a fresh migration, not a restore
    const dumpCommand = `pg_dump "${SUPABASE_DB_URL}" \
      --schema=public \
      --no-owner \
      --no-privileges \
      --file="${outputFile}"`;

    execSync(dumpCommand, { stdio: 'inherit' });

    // Get file stats
    const stats = await fs.stat(outputFile);
    const fileSizeKB = (stats.size / 1024).toFixed(2);

    console.log('\n✅ Database export complete!');
    console.log(`   File: ${outputFile}`);
    console.log(`   Size: ${fileSizeKB} KB`);
    console.log(`   Exported at: ${timestamp}`);

    // Create metadata file
    const metadata = {
      exportDate: timestamp,
      sourceDatabase: SUPABASE_DB_URL.split('@')[1]?.split('/')[0],
      filePath: outputFile,
      fileSizeBytes: stats.size,
      schemas: ['public'],
      excludedSchemas: ['auth', 'storage']
    };

    await fs.writeFile(
      './database/export-metadata.json',
      JSON.stringify(metadata, null, 2)
    );

    console.log('\n💡 Next steps:');
    console.log('   1. Review the SQL dump file');
    console.log('   2. Run: npm run import:db');

  } catch (error: any) {
    console.error('❌ Export failed:', error.message);
    throw error;
  }
}

exportDatabase();
