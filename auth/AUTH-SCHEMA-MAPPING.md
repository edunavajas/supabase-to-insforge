# Supabase → Insforge Auth Schema Mapping

## Table Overview

### ✅ Tables to Migrate

| Supabase Table | Insforge Table(s) | Purpose |
|---------------|-------------------|---------|
| `auth.users` | `_accounts` + `users` | User authentication + profiles |
| `auth.identities` | `_oauth_connections` | OAuth provider connections |

### ❌ Tables to Discard

These Supabase tables are **NOT migrated**:
- `auth.audit_log_entries` - Audit logs (transient data)
- `auth.flow_state` - OAuth flow state (temporary)
- `auth.instances` - Multi-instance management (N/A)
- `auth.sessions` - Active sessions (temporary)
- `auth.mfa_amr_claims` - MFA claims (not supported)
- `auth.mfa_factors` - MFA factors (not supported)

---

## 1. auth.users → _accounts + users

### Supabase: auth.users (Authentication Data)

```sql
CREATE TABLE auth.users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE,
  encrypted_password TEXT,        -- bcrypt hash
  email_confirmed_at TIMESTAMPTZ,
  raw_user_meta_data JSONB,       -- Extra user data
  raw_app_meta_data JSONB,        -- App metadata
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  phone TEXT,
  phone_confirmed_at TIMESTAMPTZ,
  confirmed_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  role TEXT,
  aud TEXT,
  is_super_admin BOOLEAN
);
```

### Insforge: _accounts (Authentication Data)

```sql
CREATE TABLE _accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  password TEXT,                   -- bcrypt hash (NULL for OAuth-only users)
  name TEXT,
  email_verified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Insforge: users (Profile Data)

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY REFERENCES _accounts(id) ON DELETE CASCADE,
  nickname TEXT,
  avatar_url TEXT,
  bio TEXT,
  birthday DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);
```

### Field Mapping: auth.users → _accounts

| Supabase Field | Insforge Field | Transformation |
|---------------|----------------|----------------|
| `id` | `id` | Direct copy (UUID) |
| `email` | `email` | Direct copy |
| `encrypted_password` | `password` | **Direct copy** (both use bcrypt!) |
| `email_confirmed_at IS NOT NULL` | `email_verified` | Convert to boolean |
| `raw_user_meta_data->>'name'` | `name` | Extract from JSONB |
| `created_at` | `created_at` | Direct copy |
| `updated_at` | `updated_at` | Direct copy |

### Field Mapping: auth.users → users (Profile)

| Supabase Field | Insforge Field | Transformation |
|---------------|----------------|----------------|
| `id` | `id` | Direct copy (FK to _accounts) |
| `raw_user_meta_data->>'nickname'` | `nickname` | Extract from JSONB |
| `raw_user_meta_data->>'avatar_url'` | `avatar_url` | Extract from JSONB |
| `raw_user_meta_data->>'bio'` | `bio` | Extract from JSONB |
| `raw_user_meta_data->>'birthday'` | `birthday` | Extract and cast to DATE |

---

## 2. auth.identities → _oauth_connections

### Supabase: auth.identities (OAuth Connections)

```sql
CREATE TABLE auth.identities (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,          -- 'google', 'github', etc.
  provider_id TEXT NOT NULL,       -- User's ID on provider
  identity_data JSONB,             -- Provider's user profile
  last_sign_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ,
  UNIQUE(provider, provider_id)
);
```

### Insforge: _oauth_connections (OAuth Connections)

```sql
CREATE TABLE _oauth_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES _accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,          -- 'google', 'github', etc.
  provider_account_id TEXT NOT NULL, -- User's unique ID on provider
  access_token TEXT,               -- OAuth access token
  refresh_token TEXT,              -- OAuth refresh token
  provider_data JSONB,             -- Provider's user profile
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(provider, provider_account_id)
);
```

### Field Mapping: auth.identities → _oauth_connections

| Supabase Field | Insforge Field | Transformation |
|---------------|----------------|----------------|
| `user_id` | `user_id` | Direct copy (must match _accounts.id) |
| `provider` | `provider` | Direct copy |
| `provider_id` | `provider_account_id` | Rename only |
| `identity_data` | `provider_data` | Direct copy (JSONB) |
| `created_at` | `created_at` | Direct copy |
| `updated_at` | `updated_at` | Direct copy |
| - | `access_token` | NULL (not stored in Supabase) |
| - | `refresh_token` | NULL (not stored in Supabase) |

---

## Password Migration: bcrypt Compatibility

### ✅ Direct Password Transfer Works!

Both Supabase and Insforge use **bcrypt** for password hashing:

**Supabase (GoTrue):**
```go
// Uses bcrypt
hashedPassword, _ := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
```

**Insforge (Node.js):**
```javascript
// Uses bcryptjs (compatible with bcrypt)
const hashedPassword = await bcrypt.hash(password, 10);
```

### Bcrypt Hash Format (Self-Describing)

```
$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy
│  │  │  └─────────────────────────────────────────────┘
│  │  │                     Hash (31 chars)
│  │  └─ Salt (22 chars)
│  └─ Cost factor (10 = 2^10 iterations)
└─ Algorithm version (2a = bcrypt)
```

### Test Plan

```sql
-- 1. Export hash from Supabase
SELECT id, email, encrypted_password
FROM auth.users
WHERE email = 'test@example.com';

-- Result: $2a$10$abcd...

-- 2. Import to Insforge _accounts
INSERT INTO _accounts (id, email, password, email_verified)
VALUES ('uuid', 'test@example.com', '$2a$10$abcd...', true);

-- 3. Test login via Insforge API
POST /api/auth/sessions
{ "email": "test@example.com", "password": "original-password" }

-- Expected: Login succeeds! ✅
```

**Why it works:** Bcrypt hashes are self-describing and portable across implementations.

---

## Migration Methods

### Method 1: Direct PostgreSQL Access (Recommended)

**Pros:**
- Fastest (direct DB → DB)
- Preserves exact password hashes
- Can migrate all users at once
- No API rate limits

**Cons:**
- Requires PostgreSQL credentials for both databases
- Bypasses API validation

**Use when:** Migrating large user bases, need exact data preservation

### Method 2: Via SQL Export/Import File

**Pros:**
- Works without direct database access
- Can review/edit SQL before import
- Portable

**Cons:**
- Manual process
- Need to handle file size limits

**Use when:** No direct database access, small user bases

### Method 3: Via API Endpoints

**Pros:**
- Uses official Insforge auth registration
- Validates data

**Cons:**
- ❌ Cannot set custom passwords (requires plaintext)
- ❌ Cannot preserve password hashes
- Users must reset passwords

**Use when:** OAuth-only users (no passwords to preserve)

---

## Recommended Migration Strategy

```mermaid
graph TD
    A[Export from Supabase PostgreSQL] --> B{User has password?}
    B -->|Yes| C[Direct DB Import to Insforge]
    B -->|OAuth only| D[Import via Insforge API]
    C --> E[Test password login]
    D --> E
    E --> F[Import OAuth connections]
    F --> G[Create user profiles]
```

1. **Connect to Supabase PostgreSQL** (port 5432)
2. **Export auth.users and auth.identities** to JSON/SQL
3. **Import to Insforge PostgreSQL** (port 5432):
   - Insert into `_accounts` (auth data)
   - Insert into `users` (profile data)
   - Insert into `_oauth_connections` (OAuth)
4. **Test logins** with original passwords

---

## Next Steps

1. ✅ Understand schema mapping (this document)
2. ⏳ Create export script (from Supabase)
3. ⏳ Create import script (to Insforge)
4. ⏳ Test password compatibility
5. ⏳ Handle edge cases (OAuth-only users, etc.)
