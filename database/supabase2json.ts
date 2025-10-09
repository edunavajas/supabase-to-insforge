import { Client } from 'pg';
import * as fs from 'fs/promises';
import * as dotenv from 'dotenv';

dotenv.config();

const SUPABASE_DB_URL = process.env.SUPABASE_DB_URL;
if (!SUPABASE_DB_URL) {
  console.error('❌ Error: SUPABASE_DB_URL is required in .env file');
  process.exit(1);
}

const args = process.argv.slice(2);
const tableName = args[0];

if (!tableName) {
  console.error('❌ Error: Table name is required');
  console.error('   Usage: npm run export:table -- <table_name>');
  console.error('   Example: npm run export:table -- posts');
  process.exit(1);
}

// Parse connection string
const connectionUrl = new URL(SUPABASE_DB_URL);
const client = new Client({
  host: connectionUrl.hostname,
  database: connectionUrl.pathname.slice(1) || 'postgres',
  user: connectionUrl.username || 'postgres',
  password: connectionUrl.password,
  port: parseInt(connectionUrl.port) || 5432,
  ssl: connectionUrl.hostname.includes('supabase.co')
    ? { rejectUnauthorized: false }
    : false
});

async function exportTable() {
  try {
    await client.connect();
    console.log('✅ Connected to Supabase PostgreSQL');
    console.log(`   Exporting table: ${tableName}\n`);

    // Check if table exists in public schema
    const tableCheck = await client.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = $1
      )
    `, [tableName]);

    if (!tableCheck.rows[0].exists) {
      console.error(`❌ Error: Table "${tableName}" not found in public schema`);
      process.exit(1);
    }

    // Get all data from table
    console.log(`📦 Exporting data from public.${tableName}...`);
    const result = await client.query(`SELECT * FROM public."${tableName}" ORDER BY created_at`);

    console.log(`   Found ${result.rows.length} rows`);

    // Save to JSON file
    const filename = `./database/${tableName}.json`;
    await fs.writeFile(filename, JSON.stringify(result.rows, null, 2));

    console.log(`\n✅ Export complete!`);
    console.log(`   Table: ${tableName}`);
    console.log(`   Rows: ${result.rows.length}`);
    console.log(`   File: ${filename}`);

  } catch (error: any) {
    console.error('❌ Export failed:', error.message);
    throw error;
  } finally {
    await client.end();
  }
}

exportTable();
