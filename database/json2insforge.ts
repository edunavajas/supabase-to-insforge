import * as fs from 'fs/promises';
import * as dotenv from 'dotenv';
import fetch from 'node-fetch';

dotenv.config();

const INSFORGE_API_URL = process.env.INSFORGE_API_URL;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY;

if (!INSFORGE_API_URL || !INSFORGE_API_KEY) {
  console.error('❌ Error: INSFORGE_API_URL and INSFORGE_API_KEY are required');
  process.exit(1);
}

const args = process.argv.slice(2);
const filename = args[0];

if (!filename) {
  console.error('❌ Error: JSON file path is required');
  console.error('   Usage: npm run import:table -- <path_to_json_file>');
  console.error('   Example: npm run import:table -- ./database/posts.json');
  process.exit(1);
}

// Extract table name from filename
const tableName = filename.split('/').pop()!.replace('.json', '');

/**
 * Execute SQL via Insforge HTTP API
 */
async function executeSQL(query: string, params: any[] = []): Promise<any> {
  const response = await fetch(`${INSFORGE_API_URL}/api/database/advance/rawsql/unrestricted`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${INSFORGE_API_KEY}`
    },
    body: JSON.stringify({ query, params })
  });

  if (!response.ok) {
    const error: any = await response.json();
    throw new Error(`SQL execution failed: ${error.message || response.statusText}`);
  }

  return response.json();
}

/**
 * Convert JavaScript type to PostgreSQL type
 */
function jsToSqlType(type: string): string {
  switch (type) {
    case 'string':
      return 'TEXT';
    case 'number':
      return 'NUMERIC';
    case 'boolean':
      return 'BOOLEAN';
    case 'object':
      return 'JSONB';
    default:
      return 'TEXT';
  }
}

/**
 * Analyze JSON data to detect field types
 */
async function analyzeFields(data: any[]): Promise<Record<string, string>> {
  const fields: Record<string, string> = {};

  for (const row of data) {
    for (const attr in row) {
      const value = row[attr];
      const currentType = typeof value;

      if (!fields[attr]) {
        fields[attr] = currentType;
      } else if (fields[attr] !== currentType && fields[attr] !== 'object' && value !== null) {
        // Type mismatch - cast to JSONB
        console.log(`   ℹ️  Multiple types for ${attr}: ${fields[attr]}, ${currentType} → casting to JSONB`);
        fields[attr] = 'object';
      }
    }
  }

  // Convert to SQL types
  const sqlFields: Record<string, string> = {};
  for (const attr in fields) {
    sqlFields[attr] = jsToSqlType(fields[attr]);
  }

  return sqlFields;
}

/**
 * Check if table exists and get its columns
 */
async function getTableInfo(tableName: string): Promise<{ exists: boolean; columns: string[] }> {
  try {
    const result = await executeSQL(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
    `, [tableName]);

    return {
      exists: result.rows.length > 0,
      columns: result.rows.map((r: any) => r.column_name)
    };
  } catch (error) {
    return { exists: false, columns: [] };
  }
}

/**
 * Create table if it doesn't exist
 */
async function createTable(tableName: string, fields: Record<string, string>) {
  let sql = `CREATE TABLE "${tableName}" (`;

  const fieldDefs: string[] = [];
  for (const [fieldName, fieldType] of Object.entries(fields)) {
    fieldDefs.push(`"${fieldName}" ${fieldType}`);
  }

  sql += fieldDefs.join(', ');
  sql += ')';

  await executeSQL(sql);
  console.log(`   ✅ Created table: ${tableName}`);
}

/**
 * Add missing columns to existing table
 */
async function addMissingColumns(tableName: string, existingColumns: string[], fields: Record<string, string>) {
  const missingColumns = Object.keys(fields).filter(col => !existingColumns.includes(col));

  if (missingColumns.length === 0) {
    return;
  }

  console.log(`   📋 Adding ${missingColumns.length} missing columns...`);

  for (const column of missingColumns) {
    const sql = `ALTER TABLE "${tableName}" ADD COLUMN IF NOT EXISTS "${column}" ${fields[column]}`;
    await executeSQL(sql);
    console.log(`      + ${column} (${fields[column]})`);
  }
}

/**
 * Insert data in batches
 */
async function insertData(tableName: string, data: any[], fields: Record<string, string>) {
  const BATCH_SIZE = 100;
  const fieldNames = Object.keys(fields);
  let imported = 0;

  for (let i = 0; i < data.length; i += BATCH_SIZE) {
    const batch = data.slice(i, i + BATCH_SIZE);
    const values: string[] = [];

    for (const row of batch) {
      const rowValues: string[] = [];

      for (const fieldName of fieldNames) {
        const value = row[fieldName];

        if (value === null || value === undefined) {
          rowValues.push('NULL');
        } else if (fields[fieldName] === 'JSONB' || typeof value === 'object') {
          rowValues.push(`'${JSON.stringify(value).replace(/'/g, "''")}'`);
        } else if (fields[fieldName] === 'TEXT') {
          rowValues.push(`'${String(value).replace(/'/g, "''")}'`);
        } else {
          rowValues.push(String(value));
        }
      }

      values.push(`(${rowValues.join(',')})`);
    }

    const fieldList = fieldNames.map(f => `"${f}"`).join(',');
    const sql = `INSERT INTO "${tableName}" (${fieldList}) VALUES ${values.join(',')}`;

    await executeSQL(sql);
    imported += batch.length;

    if (data.length > BATCH_SIZE) {
      console.log(`   ⬆️  Imported ${imported}/${data.length} rows...`);
    }
  }

  return imported;
}

/**
 * Handle 'users' table specially - merge with existing data
 */
async function handleUsersTable(data: any[], fields: Record<string, string>) {
  console.log('   ℹ️  Special handling for users table (merging with auth-migrated users)');

  const tableInfo = await getTableInfo('users');

  if (!tableInfo.exists) {
    console.error('   ❌ Error: users table should already exist from auth migration');
    throw new Error('users table not found - run auth migration first');
  }

  // Add missing columns
  await addMissingColumns('users', tableInfo.columns, fields);

  // Upsert data (UPDATE existing, INSERT new)
  let upserted = 0;

  for (const row of data) {
    const fieldNames = Object.keys(fields);
    const setClause = fieldNames.map(f => `"${f}" = EXCLUDED."${f}"`).join(', ');
    const fieldList = fieldNames.map(f => `"${f}"`).join(',');

    const values: string[] = [];
    for (const fieldName of fieldNames) {
      const value = row[fieldName];

      if (value === null || value === undefined) {
        values.push('NULL');
      } else if (fields[fieldName] === 'JSONB' || typeof value === 'object') {
        values.push(`'${JSON.stringify(value).replace(/'/g, "''")}'`);
      } else if (fields[fieldName] === 'TEXT') {
        values.push(`'${String(value).replace(/'/g, "''")}'`);
      } else {
        values.push(String(value));
      }
    }

    // UPSERT using ON CONFLICT
    const sql = `
      INSERT INTO "users" (${fieldList})
      VALUES (${values.join(',')})
      ON CONFLICT (id) DO UPDATE SET ${setClause}
    `;

    await executeSQL(sql);
    upserted++;
  }

  console.log(`   ✅ Merged ${upserted} user records`);
  return upserted;
}

async function main() {
  try {
    console.log('📦 Importing Supabase table to Insforge\n');
    console.log(`   Source: ${filename}`);
    console.log(`   Target table: ${tableName}`);
    console.log(`   Insforge: ${INSFORGE_API_URL}\n`);

    // Read JSON file
    const jsonData = await fs.readFile(filename, 'utf-8');
    const data = JSON.parse(jsonData);

    if (!Array.isArray(data) || data.length === 0) {
      console.error('❌ Error: JSON file must contain an array with at least one object');
      process.exit(1);
    }

    console.log(`📋 Analyzing ${data.length} rows...`);
    const fields = await analyzeFields(data);
    console.log(`   Found ${Object.keys(fields).length} fields\n`);

    // Special handling for 'users' table
    if (tableName === 'users') {
      await handleUsersTable(data, fields);
    } else {
      // Check if table exists
      const tableInfo = await getTableInfo(tableName);

      if (!tableInfo.exists) {
        console.log(`📋 Creating table: ${tableName}`);
        await createTable(tableName, fields);
      } else {
        console.log(`📋 Table exists: ${tableName}`);
        await addMissingColumns(tableName, tableInfo.columns, fields);
      }

      // Insert data
      console.log(`⬆️  Importing data...`);
      const imported = await insertData(tableName, data, fields);
      console.log(`   ✅ Imported ${imported} rows`);
    }

    console.log('\n✅ Import complete!');

  } catch (error: any) {
    console.error('❌ Import failed:', error.message);
    process.exit(1);
  }
}

main();
