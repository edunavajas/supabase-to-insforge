# Supabase → Insforge: Storage Migration

## Understanding Storage Keys

**Storage keys** are the file paths in object storage (e.g., `avatars/user123/profile.jpg`).

### Supabase Storage Structure
```sql
-- PostgreSQL: storage.objects table
SELECT
  bucket_id,              -- 'avatars'
  name as key,            -- 'user123/profile.jpg' ← THIS IS THE KEY!
  metadata,               -- {size: 12345, mimetype: 'image/jpeg'}
  owner                   -- user_id who uploaded
FROM storage.objects;
```

### Insforge Storage Structure
```sql
-- PostgreSQL: _storage table
SELECT
  bucket,                 -- 'avatars'
  key,                    -- 'user123/profile.jpg' ← THIS IS THE KEY!
  size,
  mime_type,
  uploaded_by             -- user_id who uploaded
FROM _storage;
```

## Key Preservation Strategy

### Method 1: Download → Upload with PUT (Recommended)

**Export from Supabase:**
```bash
node export-storage.js
```
This script:
1. Queries `storage.objects` table to get all keys
2. Downloads files via Supabase Storage API
3. Saves to `./storage-downloads/{bucket}/{key}`
4. Creates `manifest.json` with all metadata

**Import to Insforge:**
```bash
node import-storage.js
```
This script:
1. Reads `manifest.json`
2. Uploads each file using **PUT** method with exact key:
   ```javascript
   PUT /api/storage/buckets/{bucket}/objects/{key}
   ```
3. This preserves the original file paths!

### Method 2: Direct PostgreSQL + File Copy

For S3-to-S3 migrations:
```javascript
// Copy metadata via PostgreSQL
await insforgeDB.query(`
  INSERT INTO _storage (bucket, key, size, mime_type, uploaded_by)
  VALUES ($1, $2, $3, $4, $5)
`, [bucket, key, size, mimeType, userId]);

// Then copy files in S3
// aws s3 cp s3://supabase-bucket/key s3://insforge-bucket/key
```

## Upload Methods in Insforge

### PUT - Upload with Specific Key (For Migration)
```bash
curl -X PUT https://YOUR_INSFORGE_URL/api/storage/buckets/avatars/objects/user123%2Fprofile.jpg \
  -H 'Authorization: Bearer TOKEN' \
  -F 'file=@profile.jpg'
```
✅ **Preserves the exact key you specify**

### POST - Upload with Auto-generated Key (For New Uploads)
```bash
curl -X POST https://YOUR_INSFORGE_URL/api/storage/buckets/avatars/objects \
  -H 'Authorization: Bearer TOKEN' \
  -F 'file=@profile.jpg'
```
❌ Generates new key like `profile-1696800000-abc123.jpg`

## Configuration

### supabase-config.json
```json
{
  "url": "https://your-project.supabase.co",
  "anonKey": "your-anon-key",
  "serviceRoleKey": "your-service-role-key",
  "databasePassword": "your-postgres-password"  // For direct DB access
}
```

### insforge-config.json

**Option 1: Use API Key (Recommended for migrations)**
```json
{
  "url": "https://your-insforge-url.com",
  "apiKey": "your-api-key-here"
}
```

**Option 2: Use Admin Login**
```json
{
  "url": "https://your-insforge-url.com",
  "adminEmail": "admin@example.com",
  "adminPassword": "your-admin-password"
}
```

## Comparison: Firebase vs Supabase Approach

| Aspect | Firebase→Supabase | Supabase→Insforge |
|--------|------------------|-------------------|
| **Key Preservation** | ✅ Yes (decoded from filename) | ✅ Yes (from DB + PUT method) |
| **Metadata Migration** | ❌ No | ✅ Yes (via manifest.json) |
| **Method** | Download → Upload | Download → Upload OR Direct DB |
| **Upload API** | SDK with `upload(key, file)` | PUT with exact key |

## Example Migration Flow

```bash
# 1. Configure connections
cp supabase-config.sample.json supabase-config.json
cp insforge-config.sample.json insforge-config.json
# Edit both files with your credentials

# 2. Export from Supabase
node export-storage.js
# Creates: ./storage-downloads/{bucket}/{key}
#          ./storage-downloads/manifest.json

# 3. Review manifest
cat storage-downloads/manifest.json
# Verify all keys are correct

# 4. Import to Insforge
node import-storage.js
# Uploads files preserving exact keys

# 5. Verify
# Check Insforge dashboard or query _storage table
```

## Key Insights

1. **Keys are preserved** by using PUT method with explicit key parameter
2. **Supabase stores keys** in `storage.objects.name` column
3. **Insforge stores keys** in `_storage.key` column
4. **Both support nested paths** like `folder/subfolder/file.jpg`
5. **URL encoding required** when passing keys in URLs (`%2F` for `/`)

## Troubleshooting

**Q: Keys getting auto-renamed?**
A: Use PUT method, not POST. POST auto-generates keys.

**Q: Can I modify keys during migration?**
A: Yes! Just change the `key` field in manifest.json before importing.

**Q: What about user ownership?**
A: Upload as admin (bypass user_id check), or map Supabase owner to Insforge user_id.
