# Supabase to Insforge Migration Tools

Complete migration toolkit for moving your authentication, database, and storage from Supabase to Insforge.

---

## ⚠️ Current Status (2025-10-09)

**Database Module Status**: Work in Progress - [See MIGRATION-STATUS.md](./MIGRATION-STATUS.md) for details

- ✅ **Export**: Working with pg_dump 17
- ✅ **Transform**: Partially working (COPY conversion needs fix)
- ❌ **Import**: Blocked by "restricted operations" error

**Known Issue**: COPY statements not converting to INSERT - requires transformation script fix

**Other Modules**: Auth and Storage modules are functional

---

## 🚀 Features

- ✅ **Auth Migration** - Migrate users with password preservation (bcrypt compatible)
- ✅ **Database Migration** - Export and import tables with data
- ✅ **Storage Migration** - Transfer files with key/path preservation
- ✅ **Direct PostgreSQL Access** - Fast, reliable database-to-database migration
- ✅ **Password Compatibility** - bcrypt hashes transfer directly, users keep their passwords

## 📦 What Gets Migrated

### Authentication
- `auth.users` → `_accounts` + `users` (auth + profile data)
- `auth.identities` → `_oauth_connections` (OAuth connections)
- **Bcrypt passwords work directly** - no re-hashing needed!

### Database Tables
- Custom tables with all data
- Indexes and constraints
- Row-level security policies (manual review needed)

### Storage
- Files with preserved keys/paths
- Bucket configurations
- File metadata (size, mime-type, etc.)

## 🔧 Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Connections

Copy the sample config files:

```bash
cp supabase-config.sample.json supabase-config.json
cp insforge-config.sample.json insforge-config.json
```

Edit `supabase-config.json`:
```json
{
  "url": "https://your-project.supabase.co",
  "anonKey": "your-anon-key",
  "serviceRoleKey": "your-service-role-key",
  "databasePassword": "your-postgres-password"
}
```

Edit `insforge-config.json`:
```json
{
  "url": "https://your-insforge-url.com",
  "apiKey": "your-api-key",
  "databasePassword": "your-postgres-password"
}
```

## 📚 Migration Guides

### [Auth Migration](./auth/README.md)

Migrate users and OAuth connections:

```bash
# Test password compatibility
node auth/test-password-compatibility.js

# Export from Supabase
node auth/export-auth.js

# Import to Insforge
node auth/import-auth.js
```

**Key Feature:** Bcrypt passwords transfer directly - users keep their passwords!

### [Database Migration](./database/README.md)

Export and import database tables:

```bash
# Export a table
node database/export-table.js table_name

# Import to Insforge
node database/import-table.js table_name
```

### [Storage Migration](./storage/README.md)

Migrate files with preserved paths:

```bash
# Export from Supabase
node storage/export-storage.js

# Import to Insforge
node storage/import-storage.js
```

**Key Feature:** File keys/paths are preserved using PUT method!

## 🎯 Quick Start

**Complete migration in 3 steps:**

```bash
# 1. Auth
node auth/export-auth.js && node auth/import-auth.js

# 2. Database (for each table)
node database/export-table.js your_table && node database/import-table.js your_table

# 3. Storage
node storage/export-storage.js && node storage/import-storage.js
```

## 🔑 Key Differences: Supabase vs Insforge

| Feature | Supabase | Insforge |
|---------|----------|----------|
| **Auth Tables** | `auth.users`, `auth.identities` | `_accounts`, `_oauth_connections`, `users` |
| **Password Hash** | bcrypt | bcrypt (✅ compatible!) |
| **PostgreSQL Access** | Port 5432 (direct) | Port 5432 (direct) |
| **Storage API** | `/storage/v1/object/{bucket}/{key}` | `/api/storage/buckets/{bucket}/objects/{key}` |
| **Storage Upload** | POST with key | PUT for specific key, POST for auto-key |

## 📖 Documentation

- [Auth Schema Mapping](./auth/AUTH-SCHEMA-MAPPING.md) - Detailed field mapping
- [Storage Migration](./storage/README.md) - File migration strategies

## 🔍 Troubleshooting

### Password Migration Issues

If passwords don't work after migration:

```bash
# Test bcrypt compatibility
node auth/test-password-compatibility.js
```

Verify hashes start with `$2a$` or `$2b$`:
```sql
SELECT id, email, LEFT(password, 10) FROM _accounts LIMIT 5;
-- Should show: $2a$10$... or $2b$10$...
```

### Database Connection Issues

Test PostgreSQL connections:

```bash
# Supabase
psql "postgres://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres"

# Insforge
psql -h localhost -U postgres -d insforge -p 5432
```

### Storage Key Preservation

Ensure you're using **PUT** method (not POST) to preserve file paths:

```javascript
// ✅ Correct - preserves key
PUT /api/storage/buckets/avatars/objects/user123/profile.jpg

// ❌ Wrong - auto-generates new key
POST /api/storage/buckets/avatars/objects
```

## 🤝 Contributing

Found an issue? Have a suggestion? Please open an issue or submit a pull request!

## 📝 License

MIT License - feel free to use this for your migration needs.

## ⚠️ Important Notes

1. **Test first** - Try migrating a few users/records before doing the full migration
2. **Backup everything** - Always backup your Supabase data before migrating
3. **Check foreign keys** - Ensure user IDs match between tables
4. **Review RLS policies** - Insforge handles permissions differently
5. **OAuth tokens** - Access/refresh tokens are not migrated (users will need to re-authorize)

## 🎯 Migration Checklist

- [ ] Configure `supabase-config.json` and `insforge-config.json`
- [ ] Test password compatibility
- [ ] Export and import auth users (test with 1-2 users first)
- [ ] Verify test users can login
- [ ] Export and import all database tables
- [ ] Export and import storage files
- [ ] Test application functionality
- [ ] Update application connection strings to Insforge
- [ ] Monitor for issues

---

**Happy migrating!** 🚀

For detailed guides, see the README files in each directory:
- [auth/README.md](./auth/README.md)
- [database/README.md](./database/README.md)
- [storage/README.md](./storage/README.md)
