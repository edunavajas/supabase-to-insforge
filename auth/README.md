# Supabase → Insforge: Auth Migration Guide

Complete guide for migrating authentication data from Supabase to Insforge.

---

## 📋 Overview

### What Gets Migrated

✅ **auth.users** → **_accounts** + **users**
- User email, bcrypt passwords
- Email verification status
- User metadata (name, nickname, avatar, bio, birthday)

✅ **auth.identities** → **_oauth_connections**
- OAuth provider connections (Google, GitHub, etc.)
- Provider user IDs
- Provider profile data

### What Gets Discarded

❌ **NOT Migrated** (Transient/Session Data):
- `auth.audit_log_entries` - Audit logs
- `auth.flow_state` - OAuth flow state
- `auth.instances` - Instance management
- `auth.sessions` - Active sessions
- `auth.mfa_amr_claims` - MFA claims
- `auth.mfa_factors` - MFA factors

---

## 🔑 Password Migration: Direct Transfer Works!

### ✅ Bcrypt Compatibility

Both Supabase and Insforge use **bcrypt** for password hashing:

| Platform | Library | Algorithm | Compatible? |
|----------|---------|-----------|-------------|
| Supabase | Go bcrypt | bcrypt | ✅ Yes |
| Insforge | bcryptjs (Node.js) | bcrypt | ✅ Yes |

**Result:** Passwords can be **directly copied** from Supabase to Insforge!

### How It Works

Bcrypt hashes are **self-describing** and portable:

```
$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy
│  │  │  └─────────────────────────────────────────────┘
│  │  │                     Hash (31 chars)
│  │  └─ Salt (22 chars embedded)
│  └─ Cost factor (10 = 2^10 iterations)
└─ Algorithm version (2a = bcrypt)
```

The hash contains:
- Algorithm version
- Cost factor (number of rounds)
- Salt (random, unique per password)
- Hash (the actual encrypted password)

**No re-hashing needed!** Just copy the `encrypted_password` field directly.

---

## 📊 Database Schema Mapping

### Supabase: auth.users

```sql
CREATE TABLE auth.users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE,
  encrypted_password TEXT,        -- ← bcrypt hash
  email_confirmed_at TIMESTAMPTZ,
  raw_user_meta_data JSONB,       -- {name, nickname, avatar_url, bio, birthday}
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
```

### Insforge: _accounts (Authentication)

```sql
CREATE TABLE _accounts (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password TEXT,                   -- ← bcrypt hash (copied directly!)
  name TEXT,
  email_verified BOOLEAN,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
```

### Insforge: users (Profile)

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY REFERENCES _accounts(id) ON DELETE CASCADE,
  nickname TEXT,
  avatar_url TEXT,
  bio TEXT,
  birthday DATE,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
);
```

### Insforge: _oauth_connections

```sql
CREATE TABLE _oauth_connections (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES _accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,          -- 'google', 'github', etc.
  provider_account_id TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  provider_data JSONB,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  UNIQUE(provider, provider_account_id)
);
```

---

## 🚀 Migration Methods

### Method 1: Direct PostgreSQL Connection (Recommended)

**Pros:**
- ✅ Fastest (direct DB → DB)
- ✅ Preserves exact bcrypt hashes
- ✅ Migrates all users in one transaction
- ✅ No API rate limits

**Cons:**
- ⚠️ Requires PostgreSQL credentials
- ⚠️ Bypasses API validation

**When to use:** Large user bases, need exact data preservation

### Method 2: SQL Export/Import File

**Pros:**
- ✅ Works without direct database access
- ✅ Can review SQL before import
- ✅ Portable

**Cons:**
- ⚠️ Manual process
- ⚠️ File size limits for large datasets

**When to use:** No direct DB access, small to medium user bases

---

## 🔧 Setup

### 1. Install Dependencies

```bash
cd supabase-to-insforge
npm install
```

This installs:
- `pg` - PostgreSQL client
- `bcryptjs` - For password testing
- `@supabase/supabase-js` - Supabase SDK
- `node-fetch` - HTTP client

### 2. Configure Supabase Connection

```bash
cp supabase-config.sample.json supabase-config.json
```

Edit `supabase-config.json`:
```json
{
  "url": "https://your-project.supabase.co",
  "anonKey": "your-anon-key",
  "serviceRoleKey": "your-service-role-key",
  "databasePassword": "your-postgres-password"  // ← Find in Database Settings
}
```

**Where to find database password:**
1. Go to Supabase Dashboard
2. Project Settings → Database
3. Connection string → "postgres://postgres:**[YOUR-PASSWORD]**@..."

### 3. Configure Insforge Connection

```bash
cp insforge-config.sample.json insforge-config.json
```

Edit `insforge-config.json`:
```json
{
  "url": "https://your-insforge-url.com",
  "apiKey": "your-api-key",                    // ← Optional (for API access)
  "adminEmail": "admin@example.com",           // ← Optional (for admin login)
  "adminPassword": "your-admin-password",      // ← Optional
  "databasePassword": "your-postgres-password" // ← Required for direct DB access
}
```

**Where to find Insforge database password:**
- Check your Insforge `.env` file or Docker Compose configuration
- Default: `postgres` (if using local development)

---

## 📦 Migration Process

### Step 1: Test Password Compatibility

Before migrating, verify bcrypt compatibility:

```bash
node auth/test-password-compatibility.js
```

Expected output:
```
🧪 Testing bcrypt password compatibility

1️⃣  Creating test password hash...
   Password: MySecurePassword123!
   Hash: $2a$10$...

2️⃣  Verifying hash with bcrypt.compare()...
   Result: ✅ VALID

📋 Final Verdict:
   ✅ Bcrypt hashes ARE portable between Supabase and Insforge
   ✅ Passwords can be directly transferred without re-hashing
   ✅ Users can login with their original passwords
```

### Step 2: Export from Supabase

```bash
node auth/export-auth.js
```

This script:
1. Connects to Supabase PostgreSQL (port 5432)
2. Queries `auth.users` and `auth.identities`
3. Transforms data to Insforge format
4. Saves to `auth/auth-export.json`

Output:
```
✅ Connected to Supabase PostgreSQL

📦 Exporting auth.users...
   Found 1247 users
📦 Exporting auth.identities...
   Found 523 OAuth connections

✅ Export complete!

📊 Statistics:
   Total users: 1247
   Users with passwords: 891
   OAuth-only users: 356
   OAuth connections: 523

📄 Saved to: ./auth/auth-export.json
```

### Step 3: Review Export Data

Check the exported data before importing:

```bash
cat auth/auth-export.json | head -50
```

Verify:
- ✅ User IDs are UUIDs
- ✅ Emails are correct
- ✅ Bcrypt hashes start with `$2a$` or `$2b$`
- ✅ Metadata is properly extracted

### Step 4: Import to Insforge

```bash
node auth/import-auth.js
```

This script:
1. Connects to Insforge PostgreSQL (port 5432)
2. Begins transaction
3. Inserts into `_accounts` (auth data)
4. Inserts into `users` (profile data)
5. Inserts into `_oauth_connections` (OAuth)
6. Commits transaction

Output:
```
✅ Connected to Insforge PostgreSQL

📦 Loaded export data:
   Total users: 1247
   OAuth connections: 523

⬆️  Importing users to _accounts...
   ✅ Imported 1247/1247 accounts
⬆️  Importing user profiles to users...
   ✅ Imported 1247/1247 profiles
⬆️  Importing OAuth connections to _oauth_connections...
   ✅ Imported 523/523 OAuth connections

✅ Import complete!

📊 Summary:
   Accounts: 1247/1247
   Profiles: 1247/1247
   OAuth: 523/523
```

### Step 5: Verify Migration

Test login with a migrated user:

```bash
# Using cURL
curl -X POST https://YOUR_INSFORGE_URL/api/auth/sessions \
  -H 'Content-Type: application/json' \
  -d '{
    "email": "test@example.com",
    "password": "original-password"
  }'
```

Expected response:
```json
{
  "accessToken": "eyJhbGc...",
  "user": {
    "id": "uuid-here",
    "email": "test@example.com",
    "name": "Test User"
  }
}
```

✅ **Success!** User logged in with their original password.

---

## 🔍 Troubleshooting

### Issue: "Connection refused" to PostgreSQL

**Cause:** PostgreSQL port not exposed or wrong credentials

**Fix:**
```bash
# Check if Insforge PostgreSQL is accessible
nc -zv localhost 5432

# Or test connection
psql -h localhost -U postgres -d insforge
```

For Supabase:
```bash
# Test Supabase DB connection
psql "postgres://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres"
```

### Issue: "Passwords not working after migration"

**Cause:** Hash was corrupted or not copied correctly

**Fix:**
1. Check that bcrypt hashes in `_accounts.password` start with `$2a$` or `$2b$`
2. Run password compatibility test
3. Re-export and re-import

### Issue: "OAuth users cannot login"

**Cause:** OAuth connections not migrated or provider_account_id mismatch

**Fix:**
```sql
-- Check OAuth connections
SELECT * FROM _oauth_connections WHERE user_id = 'user-uuid';

-- Verify provider_account_id matches
SELECT provider, provider_account_id FROM _oauth_connections;
```

### Issue: "Foreign key constraint violation"

**Cause:** Trying to insert `users` profile before `_accounts`

**Fix:** Scripts insert in correct order:
1. `_accounts` first
2. `users` second (references `_accounts.id`)
3. `_oauth_connections` third (references `_accounts.id`)

---

## 📖 Field Mapping Reference

### auth.users → _accounts

| Supabase | Insforge | Notes |
|----------|----------|-------|
| `id` | `id` | UUID (keep same) |
| `email` | `email` | Direct copy |
| `encrypted_password` | `password` | **Copy bcrypt hash directly** |
| `email_confirmed_at != null` | `email_verified = true` | Convert timestamp to boolean |
| `raw_user_meta_data->>'name'` | `name` | Extract from JSONB |
| `created_at` | `created_at` | Direct copy |
| `updated_at` | `updated_at` | Direct copy |

### auth.users → users (Profile)

| Supabase | Insforge | Notes |
|----------|----------|-------|
| `id` | `id` | Same ID as `_accounts` |
| `raw_user_meta_data->>'nickname'` | `nickname` | Extract from JSONB |
| `raw_user_meta_data->>'avatar_url'` | `avatar_url` | Extract from JSONB |
| `raw_user_meta_data->>'bio'` | `bio` | Extract from JSONB |
| `raw_user_meta_data->>'birthday'` | `birthday` | Extract and cast to DATE |

### auth.identities → _oauth_connections

| Supabase | Insforge | Notes |
|----------|----------|-------|
| `user_id` | `user_id` | Must match `_accounts.id` |
| `provider` | `provider` | Direct copy ('google', 'github') |
| `provider_id` | `provider_account_id` | Provider's user ID |
| `identity_data` | `provider_data` | Provider profile (JSONB) |
| - | `access_token` | NULL (not in Supabase export) |
| - | `refresh_token` | NULL (not in Supabase export) |

---

## 🎯 Summary

1. **Passwords work directly** - bcrypt hashes are portable
2. **Use PostgreSQL connections** - Fastest and most reliable
3. **Three-table structure** - `_accounts` (auth) + `users` (profile) + `_oauth_connections` (OAuth)
4. **Test before full migration** - Verify with a few users first
5. **Preserve UUIDs** - Keep same user IDs for referential integrity

**Total migration time:** ~5-10 minutes for 10,000 users

Questions? Check `AUTH-SCHEMA-MAPPING.md` for detailed schema documentation.
