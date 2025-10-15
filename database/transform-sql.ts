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

    // 0a. Move all functions AFTER table creations (so tables exist before function validation)
    // Extract all CREATE OR REPLACE FUNCTION blocks and their ALTER FUNCTION statements
    const functionPattern = /(CREATE OR REPLACE FUNCTION[\s\S]*?END;\$\$;[\s\S]*?(?:ALTER FUNCTION[^;]+;)?)\n*/g;
    const functions: string[] = [];

    sql = sql.replace(functionPattern, (match) => {
      functions.push(match);
      return ''; // Remove from original position
    });

    if (functions.length > 0) {
      // Find the last CREATE TABLE statement
      const lastTableMatch = sql.match(/CREATE TABLE[\s\S]*?;(?=\n(?:CREATE TABLE|ALTER TABLE|DROP POLICY|CREATE POLICY|COMMENT|$))/g);
      if (lastTableMatch) {
        const lastTable = lastTableMatch[lastTableMatch.length - 1];
        const lastTablePos = sql.lastIndexOf(lastTable) + lastTable.length;

        // Insert all functions after the last table
        const functionsBlock = '\n\n-- Functions (moved after table definitions for validation)\n' + functions.join('\n');
        sql = sql.slice(0, lastTablePos) + functionsBlock + sql.slice(lastTablePos);
        console.log(`   ✓ Moved ${functions.length} functions after table definitions`);
      }
    }

    // 0. Add DROP TABLE statements before CREATE TABLE for clean re-import
    // EXCEPT for 'users' table which is system table in Insforge (created by auth migration)
    sql = sql.replace(/CREATE TABLE IF NOT EXISTS "public"\."(\w+)"/g, (match, tableName) => {
      if (tableName === 'users') {
        return match; // Don't drop users table - it's a system table
      }
      return `DROP TABLE IF EXISTS "public"."${tableName}" CASCADE;\n\n${match}`;
    });
    console.log('   ✓ Added DROP TABLE statements (except users table)');

    // 1. Remove SET commands and pg_catalog references (blocked by Insforge import API)
    // IMPORTANT: Delete lines entirely, don't comment them out (comments cause "restricted operations" error)
    const setCmdPattern = /^SET\s+.*?;$\n?/gm;
    const setCmdMatches = sql.match(setCmdPattern);
    if (setCmdMatches) {
      sql = sql.replace(setCmdPattern, '');
      console.log(`   ✓ Removed ${setCmdMatches.length}x: SET commands`);
    }

    const pgCatalogPattern = /^SELECT pg_catalog\..*?;$\n?/gm;
    const pgCatalogMatches = sql.match(pgCatalogPattern);
    if (pgCatalogMatches) {
      sql = sql.replace(pgCatalogPattern, '');
      console.log(`   ✓ Removed ${pgCatalogMatches.length}x: pg_catalog references`);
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

    // Replace extensions schema UUID functions with standard PostgreSQL
    const uuidMatches = sql.match(/"extensions"\."uuid_generate_v4"\(\)/g);
    if (uuidMatches) {
      sql = sql.replace(/"extensions"\."uuid_generate_v4"\(\)/g, 'gen_random_uuid()');
      console.log(`   ✓ Replaced ${uuidMatches.length}x: "extensions"."uuid_generate_v4"() → gen_random_uuid()`);
    }

    // 7. Remove schema operations (DROP/CREATE/COMMENT SCHEMA - blocked by Insforge)
    const dropSchemaPattern = /DROP SCHEMA.*?;$\n?/gm;
    const dropSchemaMatches = sql.match(dropSchemaPattern);
    if (dropSchemaMatches) {
      sql = sql.replace(dropSchemaPattern, '');
      console.log(`   ✓ Removed ${dropSchemaMatches.length}x: DROP SCHEMA statements`);
    }

    const createSchemaPattern = /CREATE SCHEMA.*?;$\n?/gm;
    const createSchemaMatches = sql.match(createSchemaPattern);
    if (createSchemaMatches) {
      sql = sql.replace(createSchemaPattern, '');
      console.log(`   ✓ Removed ${createSchemaMatches.length}x: CREATE SCHEMA statements`);
    }

    // Remove ALTER SCHEMA statements (blocked by Insforge)
    const alterSchemaPattern = /ALTER SCHEMA.*?;$\n?/gm;
    const alterSchemaMatches = sql.match(alterSchemaPattern);
    if (alterSchemaMatches) {
      sql = sql.replace(alterSchemaPattern, '');
      console.log(`   ✓ Removed ${alterSchemaMatches.length}x: ALTER SCHEMA statements`);
    }

    // Remove ALTER TABLE OWNER statements (blocked by Insforge)
    const alterOwnerPattern = /ALTER TABLE.*?OWNER TO.*?;$\n?/gm;
    const alterOwnerMatches = sql.match(alterOwnerPattern);
    if (alterOwnerMatches) {
      sql = sql.replace(alterOwnerPattern, '');
      console.log(`   ✓ Removed ${alterOwnerMatches.length}x: ALTER TABLE OWNER statements`);
    }

    // Remove ALTER FUNCTION OWNER statements (blocked by Insforge)
    const alterFunctionOwnerPattern = /ALTER FUNCTION.*?OWNER TO.*?;$\n?/gm;
    const alterFunctionOwnerMatches = sql.match(alterFunctionOwnerPattern);
    if (alterFunctionOwnerMatches) {
      sql = sql.replace(alterFunctionOwnerPattern, '');
      console.log(`   ✓ Removed ${alterFunctionOwnerMatches.length}x: ALTER FUNCTION OWNER statements`);
    }

    // Remove GRANT statements (blocked by Insforge)
    const grantPattern = /^GRANT.*?;$\n?/gm;
    const grantMatches = sql.match(grantPattern);
    if (grantMatches) {
      sql = sql.replace(grantPattern, '');
      console.log(`   ✓ Removed ${grantMatches.length}x: GRANT statements`);
    }

    // Remove ALTER DEFAULT PRIVILEGES statements (blocked by Insforge)
    const alterDefaultPattern = /^ALTER DEFAULT PRIVILEGES.*?(?:;|$)\n?/gm;
    const alterDefaultMatches = sql.match(alterDefaultPattern);
    if (alterDefaultMatches) {
      sql = sql.replace(alterDefaultPattern, '');
      console.log(`   ✓ Removed ${alterDefaultMatches.length}x: ALTER DEFAULT PRIVILEGES statements`);
    }

    // Remove psql commands like \restrict and \unrestrict
    const psqlRestrictPattern = /^--\s*\\(?:restrict|unrestrict).*$\n?/gm;
    const psqlRestrictMatches = sql.match(psqlRestrictPattern);
    if (psqlRestrictMatches) {
      sql = sql.replace(psqlRestrictPattern, '');
      console.log(`   ✓ Removed ${psqlRestrictMatches.length}x: psql restrict commands`);
    }

    // Remove RESET ALL statement (blocked by Insforge)
    const resetPattern = /^RESET ALL;$\n?/gm;
    const resetMatches = sql.match(resetPattern);
    if (resetMatches) {
      sql = sql.replace(resetPattern, '');
      console.log(`   ✓ Removed ${resetMatches.length}x: RESET ALL statements`);
    }

    const commentSchema = /^COMMENT ON SCHEMA.*?;$\n?/gm;
    const commentSchemaMatches = sql.match(commentSchema);
    if (commentSchemaMatches) {
      sql = sql.replace(commentSchema, '');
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
    // Insforge already has a 'users' table from auth migration (id, nickname, avatar_url, bio, birthday)
    // Supabase also has a 'users' table with potentially different columns
    // Strategy: Rename Supabase users → supabase_users, update all FK references
    console.log('\n⚠️  Checking for public.users table conflict...');

    const usersTableMatch = sql.match(/CREATE TABLE IF NOT EXISTS "public"\."users"/);
    if (usersTableMatch) {
      console.log('   ⚠️  Found public.users table - renaming to supabase_users');

      // 1. Rename CREATE TABLE users → supabase_users (with DROP statement)
      sql = sql.replace(
        /CREATE TABLE IF NOT EXISTS "public"\."users"/g,
        'DROP TABLE IF EXISTS "public"."supabase_users" CASCADE;\n\nCREATE TABLE "public"."supabase_users"'
      );
      console.log('   ✓ Renamed CREATE TABLE users → supabase_users (with DROP CASCADE)');

      // 2. Update FK references: REFERENCES "public"."users" → "public"."supabase_users"
      const publicUsersFkQuoted = /REFERENCES "public"\."users"/g;
      const publicUsersFkQuotedMatches = sql.match(publicUsersFkQuoted);
      if (publicUsersFkQuotedMatches) {
        sql = sql.replace(publicUsersFkQuoted, 'REFERENCES "public"."supabase_users"');
        console.log(`   ✓ Updated ${publicUsersFkQuotedMatches.length}x: REFERENCES "public"."users" → "public"."supabase_users"`);
      }

      // 3. Update FK references: REFERENCES public.users → public.supabase_users (unquoted)
      const publicUsersFkUnquoted = /REFERENCES public\.users/g;
      const publicUsersFkUnquotedMatches = sql.match(publicUsersFkUnquoted);
      if (publicUsersFkUnquotedMatches) {
        sql = sql.replace(publicUsersFkUnquoted, 'REFERENCES public.supabase_users');
        console.log(`   ✓ Updated ${publicUsersFkUnquotedMatches.length}x: REFERENCES public.users → public.supabase_users`);
      }

      // 4. Update INSERT INTO users → supabase_users
      const usersInserts = /INSERT INTO "public"\."users"/g;
      const usersInsertMatches = sql.match(usersInserts);
      if (usersInsertMatches) {
        sql = sql.replace(usersInserts, 'INSERT INTO "public"."supabase_users"');
        console.log(`   ✓ Updated ${usersInsertMatches.length}x: INSERT INTO users → supabase_users`);
      }

      // 5. Update ALTER TABLE users constraints → supabase_users
      const usersConstraints = /ALTER TABLE (ONLY )?"public"\."users"/g;
      const usersConstraintMatches = sql.match(usersConstraints);
      if (usersConstraintMatches) {
        sql = sql.replace(usersConstraints, (match, only) => {
          return only
            ? 'ALTER TABLE ONLY "public"."supabase_users"'
            : 'ALTER TABLE "public"."supabase_users"';
        });
        console.log(`   ✓ Updated ${usersConstraintMatches.length}x: ALTER TABLE users → supabase_users`);
      }

      // 6. Rename constraint names: users_* → supabase_users_*
      const usersConstraintNames = /CONSTRAINT "users_(\w+)"/g;
      const usersConstraintNameMatches = sql.match(usersConstraintNames);
      if (usersConstraintNameMatches) {
        sql = sql.replace(usersConstraintNames, 'CONSTRAINT "supabase_users_$1"');
        console.log(`   ✓ Updated ${usersConstraintNameMatches.length}x: CONSTRAINT users_* → supabase_users_*`);
      }

      // 7. Update CREATE INDEX statements: users_* → supabase_users_*, ON users → ON supabase_users
      const usersIndexes = /CREATE INDEX "users_(\w+)" ON "public"\."users"/g;
      const usersIndexMatches = sql.match(usersIndexes);
      if (usersIndexMatches) {
        sql = sql.replace(usersIndexes, 'CREATE INDEX "supabase_users_$1" ON "public"."supabase_users"');
        console.log(`   ✓ Updated ${usersIndexMatches.length}x: INDEX users_* → supabase_users_*`);
      }

      // 7b. Update CREATE INDEX statements with ANY pattern on users table
      const usersIndexesGeneric = /CREATE INDEX "([^"]+)" ON "public"\."users"/g;
      const usersIndexesGenericMatches = sql.match(usersIndexesGeneric);
      if (usersIndexesGenericMatches) {
        sql = sql.replace(usersIndexesGeneric, 'CREATE INDEX "$1" ON "public"."supabase_users"');
        console.log(`   ✓ Updated ${usersIndexesGenericMatches.length}x: CREATE INDEX on users → supabase_users`);
      }

      // 8. Update function bodies that reference public.users (both quoted and unquoted)
      const functionUsersQuoted = /INSERT INTO "public"\."users"/g;
      const functionUsersQuotedMatches = sql.match(functionUsersQuoted);
      if (functionUsersQuotedMatches) {
        sql = sql.replace(functionUsersQuoted, 'INSERT INTO "public"."supabase_users"');
        console.log(`   ✓ Updated ${functionUsersQuotedMatches.length}x: INSERT INTO "public"."users" → "public"."supabase_users" (in functions)`);
      }

      const functionUsersUnquoted = /INSERT INTO public\.users/g;
      const functionUsersUnquotedMatches = sql.match(functionUsersUnquoted);
      if (functionUsersUnquotedMatches) {
        sql = sql.replace(functionUsersUnquoted, 'INSERT INTO public.supabase_users');
        console.log(`   ✓ Updated ${functionUsersUnquotedMatches.length}x: INSERT INTO public.users → public.supabase_users (in functions)`);
      }

      // 9. Update COMMENT ON COLUMN statements
      const usersComments = /COMMENT ON COLUMN "public"\."users"\."(\w+)"/g;
      const usersCommentMatches = sql.match(usersComments);
      if (usersCommentMatches) {
        sql = sql.replace(usersComments, 'COMMENT ON COLUMN "public"."supabase_users"."$1"');
        console.log(`   ✓ Updated ${usersCommentMatches.length}x: COMMENT ON COLUMN users → supabase_users`);
      }

      // 10. Update RLS policies (both DROP and CREATE)
      const usersPoliciesDrop = /DROP POLICY IF EXISTS "([^"]+)" ON "public"\."users"/g;
      const usersPoliciesDropMatches = sql.match(usersPoliciesDrop);
      if (usersPoliciesDropMatches) {
        sql = sql.replace(usersPoliciesDrop, 'DROP POLICY IF EXISTS "$1" ON "public"."supabase_users"');
        console.log(`   ✓ Updated ${usersPoliciesDropMatches.length}x: DROP POLICY on users → supabase_users`);
      }

      const usersPoliciesCreate = /CREATE POLICY "([^"]+)" ON "public"\."users"/g;
      const usersPoliciesCreateMatches = sql.match(usersPoliciesCreate);
      if (usersPoliciesCreateMatches) {
        sql = sql.replace(usersPoliciesCreate, 'CREATE POLICY "$1" ON "public"."supabase_users"');
        console.log(`   ✓ Updated ${usersPoliciesCreateMatches.length}x: CREATE POLICY on users → supabase_users`);
      }
    } else {
      console.log('   ✓ No public.users table found - no conflict');
    }

    // 14. Make all RLS policies idempotent (add DROP IF EXISTS before CREATE POLICY)
    console.log('\n🔒 Making RLS policies idempotent...');

    const policyPattern = /CREATE POLICY "([^"]+)" ON "([^"]+)"\."([^"]+)"/g;
    const policyMatches = [...sql.matchAll(policyPattern)];

    if (policyMatches.length > 0) {
      // Add DROP IF EXISTS before each CREATE POLICY
      for (let i = policyMatches.length - 1; i >= 0; i--) {
        const match = policyMatches[i];
        const policyName = match[1];
        const schema = match[2];
        const tableName = match[3];
        const dropStatement = `DROP POLICY IF EXISTS "${policyName}" ON "${schema}"."${tableName}";\n`;

        sql = sql.slice(0, match.index!) + dropStatement + sql.slice(match.index!);
      }
      console.log(`   ✓ Added DROP IF EXISTS for ${policyMatches.length} existing policies`);
    }

    // 15. Add admin RLS policies for project_admin role
    // Insforge API keys use project_admin role, which respects RLS (unlike Supabase service_role)
    console.log('\n🔒 Adding admin RLS policies for project_admin role...');

    // Find all tables with RLS enabled
    const rlsTables = sql.match(/ALTER TABLE "public"\."(\w+)" ENABLE ROW LEVEL SECURITY;/g);
    if (rlsTables) {
      const tableNames = rlsTables.map(line => {
        const match = line.match(/ALTER TABLE "public"\."(\w+)" ENABLE ROW LEVEL SECURITY;/);
        return match ? match[1] : null;
      }).filter(Boolean);

      console.log(`   Found ${tableNames.length} tables with RLS enabled`);

      // Add admin policies for each RLS table (with DROP IF EXISTS for idempotency)
      let adminPolicies = '\n-- Admin policies for project_admin role (equivalent to Supabase service_role)\n';
      adminPolicies += '-- Insforge API keys use project_admin role and need explicit policies\n\n';

      for (const tableName of tableNames) {
        adminPolicies += `DROP POLICY IF EXISTS "Admin full access to ${tableName}" ON "public"."${tableName}";\n`;
        adminPolicies += `CREATE POLICY "Admin full access to ${tableName}" ON "public"."${tableName}" TO "project_admin" USING (true) WITH CHECK (true);\n\n`;
      }

      // Insert admin policies before the first CREATE POLICY statement
      const firstPolicyPos = sql.search(/CREATE POLICY/);
      if (firstPolicyPos > -1) {
        sql = sql.slice(0, firstPolicyPos) + adminPolicies + sql.slice(firstPolicyPos);
        console.log(`   ✓ Added admin policies for ${tableNames.length} tables: ${tableNames.join(', ')}`);
      }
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
