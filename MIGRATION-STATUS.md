# Supabase to Insforge Migration - Current Status

**Date**: 2025-10-09
**Status**: ⚠️ In Progress - Blocked by Insforge Import API Restrictions

---

## 🎯 Goal

Migrate database schema and data from Supabase to Insforge using:
1. `pg_dump` to export from Supabase
2. SQL transformation script to make compatible with Insforge
3. Insforge API `/api/database/advance/import` to import

---

## ✅ What Works

### 1. Export from Supabase
- ✅ Using `pg_dump` version 17.6 (upgraded via Homebrew)
- ✅ Flags: `--schema=public --no-owner --no-privileges`
- ✅ No DROP statements (removed `--clean` and `--if-exists` flags)
- ✅ Exports schema + data successfully

**Command**:
```bash
npm run export:db
```

### 2. SQL Transformations Applied
The `transform-sql.ts` script successfully removes/transforms:

| Transformation | Status |
|---------------|--------|
| ✅ Remove `SET` commands | Working |
| ✅ Remove `pg_catalog` references | Working |
| ✅ Remove psql commands (`\restrict`, `\unrestrict`) | Working |
| ✅ Transform `auth.users` → `_accounts` in foreign keys | Working |
| ✅ Remove `CREATE SCHEMA` statements | Working |
| ✅ Remove `COMMENT ON SCHEMA` statements | Working |
| ✅ Convert `COPY ... FROM stdin` → `INSERT` statements | **Not working** |
| ⚠️ Remove `GRANT` statements | Added but untested |
| ⚠️ Remove `ALTER SCHEMA` statements | Added but untested |
| ⚠️ Remove `ALTER TABLE OWNER` statements | Added but untested |
| ⚠️ Remove `ALTER DEFAULT PRIVILEGES` statements | Added but untested |
| ⚠️ Remove `RESET ALL` statement | Added but untested |

**Command**:
```bash
npm run transform:db
```

---

## ❌ Current Blocker

### Issue: "Query contains restricted operations"

When running `npm run import:db`, Insforge API returns:
```
Import failed: Query contains restricted operations
```

### Root Cause

The transformed SQL still contains operations blocked by Insforge's import API. After reviewing the output, the issue is:

**The `COPY ... FROM stdin` statements are NOT being converted to INSERT!**

Looking at lines 59-63 of `insforge-ready.sql`:
```sql
COPY public.posts (id, user_id, title, content, published, created_at, updated_at) FROM stdin;
6977225e-0d3f-45bd-8bfd-5e42bb56a8af	550e8400-e29b-41d4-a716-446655440001	...
...
-- (removed psql command)
```

**Why**: The transformation script removes `\.` (the COPY terminator) at line 40-46 BEFORE the COPY→INSERT conversion runs at line 188-220. The regex needs `\.` to work:

```typescript
const copyRegex = /COPY\s+(\S+)\s+\(([^)]+)\)\s+FROM\s+stdin;([\s\S]*?)\n\\\./gm;
//                                                                          ^^^^^ needs this!
```

---

## 🔧 Solutions Tried

### Attempt 1: Use `--clean` flag removal
- ✅ **Success**: Removed DROP statements
- ❌ **Problem**: Still had GRANT/OWNER statements

### Attempt 2: Upgrade pg_dump to version 17
- ✅ **Success**: Version 17.6 installed via Homebrew
- ✅ **Success**: `--no-owner --no-privileges` flags now work
- ❌ **Problem**: COPY statements still in output

### Attempt 3: Add transformation rules for GRANT/ALTER/RESET
- ⚠️ **Status**: Added to script but not working yet
- ❌ **Problem**: COPY statements must be converted first

---

## 🚀 Next Steps (To Complete Migration)

### Priority 1: Fix COPY → INSERT Conversion

**Problem**: The regex breaks because `\.` is removed too early.

**Solution**: Reorder transformations - convert COPY statements BEFORE removing psql commands.

**Code Change Needed** in `transform-sql.ts`:
```typescript
// Move lines 40-46 (psql command removal) to AFTER line 220 (COPY conversion)
// OR: Update regex to not rely on \. terminator
```

### Priority 2: Test with Fixed Transformation

1. Fix COPY conversion order
2. Re-run: `npm run transform:db`
3. Verify `insforge-ready.sql` has INSERT statements, not COPY
4. Re-run: `npm run import:db`

### Priority 3: Handle Any Remaining Restrictions

If import still fails, check for:
- GRANT statements
- ALTER SCHEMA/TABLE OWNER statements
- ALTER DEFAULT PRIVILEGES statements
- RESET ALL statements

---

## 📊 Migration Test Data

**Test Dataset**:
- 1 table: `posts`
- 3 rows with sample data
- Foreign key to `_accounts` (auth users)

**Sample Data**:
```sql
INSERT INTO public.posts VALUES
  ('6977225e...', '550e8400...', 'First Post', 'This is my first post...', true, '2025-10-09 05:26:34+00', '2025-10-09 05:26:34+00'),
  ('40fdaf7b...', 'ce6e4b9e...', 'Migration Test', 'Testing Supabase to Insforge...', true, '2025-10-09 05:26:34+00', '2025-10-09 05:26:34+00'),
  ('4c7db4a0...', '75013062...', 'OAuth User Post', 'Post from OAuth user', false, '2025-10-09 05:26:34+00', '2025-10-09 05:26:34+00');
```

---

## 🛠 Environment Setup

### Requirements
- ✅ PostgreSQL 17.6 (Homebrew)
- ✅ Supabase CLI (for local testing)
- ✅ Node.js 23.3.0
- ✅ TypeScript 5.3.3

### Configuration (.env)
```bash
SUPABASE_DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres
INSFORGE_API_URL=http://localhost:7130
INSFORGE_API_KEY=ik_fff113df777823a0518b8067e4f4f49bb11661904af26b9fda2ac80892b0558c
```

---

## 📝 Key Learnings

1. **pg_dump version matters**: Must match source database version (17.6) for `--no-owner --no-privileges` to work properly

2. **Insforge import API is restrictive**: Blocks many standard PostgreSQL operations:
   - `DROP` statements
   - `GRANT` statements
   - `ALTER SCHEMA/OWNER` statements
   - `COPY ... FROM stdin` statements
   - `RESET ALL` statements

3. **Transformation order matters**: Must convert COPY before removing psql terminators

4. **Use CLI flags over manual transformation**: When possible, use pg_dump flags to avoid operations rather than stripping them later

---

## 🔗 Related Files

- `database/export-database.ts` - Export script
- `database/transform-sql.ts` - SQL transformation script ⚠️ **Needs fix**
- `database/import-database.ts` - Import script
- `database/supabase-dump.sql` - Raw export
- `database/insforge-ready.sql` - Transformed (but incomplete)

---

## 📞 Support Notes

**Insforge Import API Endpoint**: `/api/database/advance/import`
- Method: POST
- Content-Type: multipart/form-data
- Authorization: Bearer token required
- Accepts: `.sql` files
- **Restrictions**: Unknown complete list - discovered through trial/error

---

**Last Updated**: 2025-10-09
**Next Session**: Fix COPY conversion order in transform-sql.ts
