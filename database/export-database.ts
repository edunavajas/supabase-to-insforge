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

    console.log('📦 Running Supabase dump...');
    console.log(`   Source: ${SUPABASE_DB_URL.split('@')[1]?.split('/')[0] || 'Supabase'}`);
    console.log(`   Output: ${outputFile}\n`);

    // Use Supabase CLI dump command (handles version matching automatically)
    // Need to dump schema and data separately, then combine
    // Check if using local Supabase (localhost/127.0.0.1) or remote
    const isLocal = SUPABASE_DB_URL.includes('localhost') || SUPABASE_DB_URL.includes('127.0.0.1');

    const schemaFile = './database/temp-schema.sql';
    const dataFile = './database/temp-data.sql';

    console.log('   Step 1/3: Dumping schema...');
    const schemaCommand = isLocal
      ? `supabase db dump --local --schema public --file "${schemaFile}"`
      : `supabase db dump --db-url "${SUPABASE_DB_URL}" --schema public --file "${schemaFile}"`;
    execSync(schemaCommand, { stdio: 'inherit' });

    console.log('   Step 2/3: Dumping data...');
    const dataCommand = isLocal
      ? `supabase db dump --local --schema public --data-only --file "${dataFile}"`
      : `supabase db dump --db-url "${SUPABASE_DB_URL}" --schema public --data-only --file "${dataFile}"`;
    execSync(dataCommand, { stdio: 'inherit' });

    console.log('   Step 3/3: Combining schema + data...');
    // Read both files and combine them
    const schemaContent = await fs.readFile(schemaFile, 'utf-8');
    const dataContent = await fs.readFile(dataFile, 'utf-8');

    // Combine: schema first, then data
    await fs.writeFile(outputFile, schemaContent + '\n\n-- Data insertion\n\n' + dataContent);

    // Clean up temp files
    await fs.unlink(schemaFile);
    await fs.unlink(dataFile);

    // Get file stats
    const stats = await fs.stat(outputFile);
    const fileSizeKB = (stats.size / 1024).toFixed(2);

    console.log('\n✅ Database export complete!');
    console.log(`   File: ${outputFile}`);
    console.log(`   Size: ${fileSizeKB} KB`);
    console.log(`   Exported at: ${timestamp}`);

    console.log('\n💡 Next steps:');
    console.log('   1. Review the SQL dump file');
    console.log('   2. Run: npm run transform:db');
    console.log('   3. Run: npm run import:db');

  } catch (error: any) {
    console.error('❌ Export failed:', error.message);
    throw error;
  }
}

exportDatabase();
