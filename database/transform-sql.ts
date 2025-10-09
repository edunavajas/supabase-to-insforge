import * as fs from 'fs/promises';
import * as dotenv from 'dotenv';

dotenv.config();

const args = process.argv.slice(2);
const inputFile = args[0] || './database/supabase-dump.sql';
const outputFile = args[1] || './database/insforge-ready.sql';

/**
 * Transform Supabase SQL to Insforge-compatible SQL
 */
async function transformSQL() {
  try {
    console.log('🔄 Transforming Supabase SQL to Insforge format...\n');
    console.log(`   Input: ${inputFile}`);
    console.log(`   Output: ${outputFile}\n`);

    // Read the SQL file
    let sql = await fs.readFile(inputFile, 'utf-8');
    const originalLength = sql.length;

    console.log('📝 Applying transformations...\n');

    // 1. Remove SET commands and pg_catalog references (blocked by Insforge import API)
    const setCmdPattern = /^SET\s+.*?;$/gm;
    const setCmdMatches = sql.match(setCmdPattern);
    if (setCmdMatches) {
      sql = sql.replace(setCmdPattern, '-- (removed SET command - not needed in Insforge)');
      console.log(`   ✓ Removed ${setCmdMatches.length}x: SET commands`);
    }

    const pgCatalogPattern = /^SELECT pg_catalog\..*?;$/gm;
    const pgCatalogMatches = sql.match(pgCatalogPattern);
    if (pgCatalogMatches) {
      sql = sql.replace(pgCatalogPattern, '-- (removed pg_catalog reference - blocked by Insforge)');
      console.log(`   ✓ Removed ${pgCatalogMatches.length}x: pg_catalog references`);
    }

    // Remove psql-specific commands (\restrict, \unrestrict, etc.)
    const psqlCmdPattern = /^\\.*$/gm;
    const psqlCmdMatches = sql.match(psqlCmdPattern);
    if (psqlCmdMatches) {
      sql = sql.replace(psqlCmdPattern, '-- (removed psql command)');
      console.log(`   ✓ Removed ${psqlCmdMatches.length}x: psql commands`);
    }

    // 2. Transform auth.uid() references
    const authUidQuoted = /"auth"\."uid"\(\)/g;
    const authUidMatches = sql.match(authUidQuoted);
    if (authUidMatches) {
      sql = sql.replace(authUidQuoted, 'uid()');
      console.log(`   ✓ Replaced ${authUidMatches.length}x: "auth"."uid"() → uid()`);
    }

    const authUidUnquoted = /auth\.uid\(\)/g;
    const authUidUnquotedMatches = sql.match(authUidUnquoted);
    if (authUidUnquotedMatches) {
      sql = sql.replace(authUidUnquoted, 'uid()');
      console.log(`   ✓ Replaced ${authUidUnquotedMatches.length}x: auth.uid() → uid()`);
    }

    // 3. Transform foreign key references: auth.users → _accounts
    // Handle both quoted and unquoted versions
    const authUsersFkQuoted = /REFERENCES "auth"\."users"/g;
    const authUsersFkQuotedMatches = sql.match(authUsersFkQuoted);
    if (authUsersFkQuotedMatches) {
      sql = sql.replace(authUsersFkQuoted, 'REFERENCES "_accounts"');
      console.log(`   ✓ Replaced ${authUsersFkQuotedMatches.length}x: REFERENCES "auth"."users" → "_accounts"`);
    }

    const authUsersFkUnquoted = /REFERENCES auth\.users/g;
    const authUsersFkUnquotedMatches = sql.match(authUsersFkUnquoted);
    if (authUsersFkUnquotedMatches) {
      sql = sql.replace(authUsersFkUnquoted, 'REFERENCES _accounts');
      console.log(`   ✓ Replaced ${authUsersFkUnquotedMatches.length}x: REFERENCES auth.users → _accounts`);
    }

    // 5. Remove Supabase-specific extensions
    const supabaseExtensions = [
      { pattern: /CREATE EXTENSION IF NOT EXISTS "pg_graphql".*?;/gs, name: 'pg_graphql' },
      { pattern: /CREATE EXTENSION IF NOT EXISTS "supabase_vault".*?;/gs, name: 'supabase_vault' },
    ];

    for (const { pattern, name } of supabaseExtensions) {
      const matches = sql.match(pattern);
      if (matches) {
        sql = sql.replace(pattern, `-- (removed Supabase-specific extension: ${name})`);
        console.log(`   ✓ Removed extension: ${name}`);
      }
    }

    // 6. Remove schema references in CREATE EXTENSION statements
    sql = sql.replace(/WITH SCHEMA "graphql"/g, '');
    sql = sql.replace(/WITH SCHEMA "extensions"/g, '');
    sql = sql.replace(/WITH SCHEMA "vault"/g, '');
    console.log(`   ✓ Cleaned up schema references in extensions`);

    // 7. Remove schema operations (DROP/CREATE/COMMENT SCHEMA - blocked by Insforge)
    const dropSchemaPattern = /DROP SCHEMA.*?;/g;
    const dropSchemaMatches = sql.match(dropSchemaPattern);
    if (dropSchemaMatches) {
      sql = sql.replace(dropSchemaPattern, '-- (removed DROP SCHEMA - blocked by Insforge)');
      console.log(`   ✓ Removed ${dropSchemaMatches.length}x: DROP SCHEMA statements`);
    }

    const createSchemaPattern = /CREATE SCHEMA.*?;/g;
    const createSchemaMatches = sql.match(createSchemaPattern);
    if (createSchemaMatches) {
      sql = sql.replace(createSchemaPattern, '-- (removed CREATE SCHEMA - public schema already exists)');
      console.log(`   ✓ Removed ${createSchemaMatches.length}x: CREATE SCHEMA statements`);
    }

    // Remove ALTER SCHEMA statements (blocked by Insforge)
    const alterSchemaPattern = /ALTER SCHEMA.*?;/g;
    const alterSchemaMatches = sql.match(alterSchemaPattern);
    if (alterSchemaMatches) {
      sql = sql.replace(alterSchemaPattern, '-- (removed ALTER SCHEMA - blocked by Insforge)');
      console.log(`   ✓ Removed ${alterSchemaMatches.length}x: ALTER SCHEMA statements`);
    }

    // Remove ALTER TABLE OWNER statements (blocked by Insforge)
    const alterOwnerPattern = /ALTER TABLE.*?OWNER TO.*?;/g;
    const alterOwnerMatches = sql.match(alterOwnerPattern);
    if (alterOwnerMatches) {
      sql = sql.replace(alterOwnerPattern, '-- (removed ALTER TABLE OWNER - blocked by Insforge)');
      console.log(`   ✓ Removed ${alterOwnerMatches.length}x: ALTER TABLE OWNER statements`);
    }

    // Remove GRANT statements (blocked by Insforge)
    const grantPattern = /GRANT.*?;/g;
    const grantMatches = sql.match(grantPattern);
    if (grantMatches) {
      sql = sql.replace(grantPattern, '-- (removed GRANT - blocked by Insforge)');
      console.log(`   ✓ Removed ${grantMatches.length}x: GRANT statements`);
    }

    // Remove ALTER DEFAULT PRIVILEGES statements (blocked by Insforge)
    const alterDefaultPattern = /ALTER DEFAULT PRIVILEGES.*?;/g;
    const alterDefaultMatches = sql.match(alterDefaultPattern);
    if (alterDefaultMatches) {
      sql = sql.replace(alterDefaultPattern, '-- (removed ALTER DEFAULT PRIVILEGES - blocked by Insforge)');
      console.log(`   ✓ Removed ${alterDefaultMatches.length}x: ALTER DEFAULT PRIVILEGES statements`);
    }

    // Remove RESET ALL statement (blocked by Insforge)
    const resetPattern = /RESET ALL;/g;
    const resetMatches = sql.match(resetPattern);
    if (resetMatches) {
      sql = sql.replace(resetPattern, '-- (removed RESET ALL - blocked by Insforge)');
      console.log(`   ✓ Removed ${resetMatches.length}x: RESET ALL statements`);
    }

    const commentSchema = /COMMENT ON SCHEMA.*?;/g;
    const commentSchemaMatches = sql.match(commentSchema);
    if (commentSchemaMatches) {
      sql = sql.replace(commentSchema, '-- (removed COMMENT ON SCHEMA - not needed)');
      console.log(`   ✓ Removed ${commentSchemaMatches.length}x: COMMENT ON SCHEMA statements`);
    }

    // 8. Transform service_role to project_admin
    const serviceRole = /"service_role"/g;
    const serviceRoleMatches = sql.match(serviceRole);
    if (serviceRoleMatches) {
      sql = sql.replace(serviceRole, '"project_admin"');
      console.log(`   ✓ Replaced ${serviceRoleMatches.length}x: "service_role" → "project_admin"`);
    }

    // 9. Remove ALTER PUBLICATION statements (Insforge doesn't use these)
    const alterPubRegex = /ALTER PUBLICATION.*?;/g;
    const alterPubMatches = sql.match(alterPubRegex);
    if (alterPubMatches) {
      sql = sql.replace(alterPubRegex, '-- (removed ALTER PUBLICATION - not needed in Insforge)');
      console.log(`   ✓ Removed ${alterPubMatches.length}x: ALTER PUBLICATION statements`);
    }

    // 10. Transform service_role in GRANT statements
    const grantServiceRole = /TO "service_role"/g;
    const grantServiceRoleMatches = sql.match(grantServiceRole);
    if (grantServiceRoleMatches) {
      sql = sql.replace(grantServiceRole, 'TO "project_admin"');
      console.log(`   ✓ Replaced ${grantServiceRoleMatches.length}x: TO "service_role" → TO "project_admin" in GRANT statements`);
    }

    // 11. Log if ALTER DEFAULT PRIVILEGES were transformed
    if (sql.includes('ALTER DEFAULT PRIVILEGES')) {
      console.log(`   ✓ Transformed service_role in ALTER DEFAULT PRIVILEGES statements`);
    }

    // 12. Handle public.users table conflict
    // Insforge already has a 'users' table with different schema (nickname, avatar_url, bio, birthday)
    // Supabase dump has 'users' table with different schema (credits, email)
    // Strategy: Add columns to existing users table instead of recreating it
    console.log('\n⚠️  Checking for public.users table conflict...');

    const usersTableCreate = /CREATE TABLE IF NOT EXISTS "public"\."users"[^;]+;/gs;
    if (sql.match(usersTableCreate)) {
      console.log('   ⚠️  Found public.users table - transforming to ADD COLUMN statements');

      // Extract the users table creation and convert to ALTER TABLE ADD COLUMN
      sql = sql.replace(usersTableCreate, () => {
        return `-- Original Supabase users table - converted to column additions
-- Insforge already has a users table, so we add missing columns instead

-- Add Supabase-specific columns to existing Insforge users table
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "credits" integer DEFAULT 500;
ALTER TABLE "public"."users" ADD COLUMN IF NOT EXISTS "email" text;

-- Note: The following columns already exist in Insforge users table:
-- - id (PRIMARY KEY)
-- - created_at (with timezone)
-- Plus: nickname, avatar_url, bio, birthday, updated_at`;
      });

      console.log('   ✓ Converted users table creation to ADD COLUMN statements');
    }

    // 13. Remove users_pkey constraint (already exists in Insforge)
    const usersPkey = /ALTER TABLE ONLY "public"\."users"\s+ADD CONSTRAINT "users_pkey" PRIMARY KEY \("id"\);/g;
    if (sql.match(usersPkey)) {
      sql = sql.replace(usersPkey, '-- (users_pkey already exists in Insforge)');
      console.log('   ✓ Removed duplicate users_pkey constraint');
    }

    // 14. Convert COPY FROM stdin to INSERT statements (import API doesn't support COPY)
    console.log('\n🔄 Converting COPY statements to INSERT...');

    // Match: COPY table_name (columns) FROM stdin; ... data rows ... \.
    const copyRegex = /COPY\s+(\S+)\s+\(([^)]+)\)\s+FROM\s+stdin;([\s\S]*?)\n\\\./gm;
    let copyConversions = 0;

    sql = sql.replace(copyRegex, (_match, tableName, columnList, dataBlock) => {
      const rows = dataBlock.trim().split('\n').filter((line: string) => line.trim().length > 0);

      if (rows.length === 0) {
        return `-- No data for ${tableName}`;
      }

      copyConversions++;
      const insertStatements = rows.map((row: string) => {
        const values = row.split('\t').map((val: string) => {
          // Handle special PostgreSQL values
          if (val === '\\N') return 'NULL';  // NULL marker
          if (val === 't') return 'true';    // Boolean true
          if (val === 'f') return 'false';   // Boolean false
          // Escape single quotes and wrap in quotes
          return `'${val.replace(/'/g, "''")}'`;
        });
        return `INSERT INTO ${tableName} (${columnList}) VALUES (${values.join(', ')});`;
      });

      return insertStatements.join('\n');
    });

    if (copyConversions > 0) {
      console.log(`   ✓ Converted ${copyConversions}x COPY statements to INSERT statements`);
    }

    // 15. Check for other Supabase-specific functions that might need transformation
    const supabaseSpecific = [
      { pattern: /auth\.jwt\(\)/g, name: 'auth.jwt()' },
      { pattern: /auth\.role\(\)/g, name: 'auth.role()' },
      { pattern: /auth\.email\(\)/g, name: 'auth.email()' },
    ];

    for (const { pattern, name } of supabaseSpecific) {
      const matches = sql.match(pattern);
      if (matches) {
        console.log(`   ⚠️  WARNING: Found ${matches.length}x ${name} - may need manual review`);
      }
    }

    // Write transformed SQL
    await fs.writeFile(outputFile, sql, 'utf-8');

    const stats = await fs.stat(outputFile);
    const fileSizeKB = (stats.size / 1024).toFixed(2);

    console.log(`\n✅ Transformation complete!`);
    console.log(`   Original size: ${(originalLength / 1024).toFixed(2)} KB`);
    console.log(`   Output size: ${fileSizeKB} KB`);
    console.log(`   Output file: ${outputFile}`);

    console.log('\n💡 Next steps:');
    console.log('   1. Review the transformed SQL file');
    console.log('   2. Run: npm run import:db');

  } catch (error: any) {
    console.error('❌ Transformation failed:', error.message);
    process.exit(1);
  }
}

transformSQL();
