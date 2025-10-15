import * as dotenv from 'dotenv';
import fetch from 'node-fetch';

dotenv.config();

const INSFORGE_API_URL = process.env.INSFORGE_API_URL;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY;

if (!INSFORGE_API_URL) {
  console.error('❌ Error: INSFORGE_API_URL is required in .env file');
  process.exit(1);
}

if (!INSFORGE_API_KEY) {
  console.error('❌ Error: INSFORGE_API_KEY is required in .env file');
  process.exit(1);
}

/**
 * Execute raw SQL query via Insforge HTTP API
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
    const error = await response.json();
    throw new Error(`SQL execution failed: ${error.message || response.statusText}`);
  }

  const result = await response.json();
  // Return the full result object with both rows and metadata
  return result;
}

/**
 * Universal URL replacement function
 * Replaces ALL Supabase storage URLs with Insforge URLs throughout entire JSONB columns
 *
 * Supabase format:
 * https://PROJECT.supabase.co/storage/v1/object/public/BUCKET/KEY
 *
 * Insforge format:
 * http://localhost:7130/api/storage/buckets/BUCKET/objects/KEY
 */
async function updateStorageUrls() {
  try {
    console.log('✅ Connected to Insforge API\n');

    // Get Supabase URL pattern from existing data
    const sampleResult = await executeSQL(`
      SELECT input::text as sample
      FROM public.generations
      WHERE input::text LIKE '%supabase.co/storage%'
      LIMIT 1
    `);

    const rows = sampleResult.rows || sampleResult || [];
    if (rows.length === 0) {
      console.log('ℹ️  No Supabase storage URLs found in database');
      return;
    }

    // Extract Supabase project ID from sample URL
    const sampleUrl = rows[0].sample;
    const supabaseUrlMatch = sampleUrl.match(/https:\/\/([^.]+)\.supabase\.co/);
    if (!supabaseUrlMatch) {
      console.error('❌ Could not extract Supabase project ID from URLs');
      process.exit(1);
    }

    const supabaseProjectId = supabaseUrlMatch[1];
    const supabaseStorageUrl = `https://${supabaseProjectId}.supabase.co/storage/v1/object/public/`;
    const insforgeStorageUrl = `${INSFORGE_API_URL}/api/storage/buckets/`;

    console.log(`🔄 Universal URL Replacement...`);
    console.log(`   From: ${supabaseStorageUrl}{bucket}/{key}`);
    console.log(`   To:   ${insforgeStorageUrl}{bucket}/objects/{key}\n`);

    // Count URLs to update
    const countResult = await executeSQL(`
      SELECT
        COUNT(*) FILTER (WHERE input::text LIKE $1) as input_urls,
        COUNT(*) FILTER (WHERE output::text LIKE $1) as output_urls
      FROM public.generations
    `, [`%${supabaseStorageUrl}%`]);

    const countRows = countResult.rows || countResult || [];
    const { input_urls, output_urls } = countRows[0] || { input_urls: 0, output_urls: 0 };
    console.log(`📊 Found:`);
    console.log(`   - ${input_urls} generations with Supabase URLs in input`);
    console.log(`   - ${output_urls} generations with Supabase URLs in output\n`);

    // UNIVERSAL UPDATE: Use regex_replace on entire JSONB column
    // This replaces ALL occurrences of Supabase URLs in ANY field within the JSONB
    // Pattern matches URLs in objects (followed by ") AND arrays (followed by ", or ])
    console.log('⏳ Universally updating ALL URLs in input column...');
    const inputResult = await executeSQL(`
      UPDATE public.generations
      SET input = regexp_replace(
        input::text,
        '${supabaseStorageUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^/]+)/([^"\\]]+)',
        '${insforgeStorageUrl.replace(/\$/g, '$$$$')}\\1/objects/\\2',
        'g'
      )::jsonb
      WHERE input::text LIKE $1
    `, [`%${supabaseStorageUrl}%`]);

    const inputRowCount = inputResult.rowCount || inputResult.affectedRows || 0;
    console.log(`   ✅ Updated ${inputRowCount} records in input column\n`);

    console.log('⏳ Universally updating ALL URLs in output column...');
    const outputResult = await executeSQL(`
      UPDATE public.generations
      SET output = regexp_replace(
        output::text,
        '${supabaseStorageUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^/]+)/([^"\\]]+)',
        '${insforgeStorageUrl.replace(/\$/g, '$$$$')}\\1/objects/\\2',
        'g'
      )::jsonb
      WHERE output::text LIKE $1
    `, [`%${supabaseStorageUrl}%`]);

    const outputRowCount = outputResult.rowCount || outputResult.affectedRows || 0;
    console.log(`   ✅ Updated ${outputRowCount} records in output column\n`);

    // Verify no Supabase URLs remain
    const remainingResult = await executeSQL(`
      SELECT COUNT(*) as remaining
      FROM public.generations
      WHERE input::text LIKE $1 OR output::text LIKE $1
    `, [`%${supabaseStorageUrl}%`]);

    const remainingRows = remainingResult.rows || remainingResult || [];
    const remaining = parseInt(remainingRows[0]?.remaining || '0');

    if (remaining === 0) {
      console.log('✅ All Supabase storage URLs have been updated!');
      console.log('\n📋 Summary:');
      console.log(`   - Input records updated: ${inputRowCount}`);
      console.log(`   - Output records updated: ${outputRowCount}`);
      console.log(`   - Remaining Supabase URLs: ${remaining}`);
      console.log('\n💡 Next steps:');
      console.log('   1. Test your application');
      console.log('   2. Verify images/videos load correctly from Insforge');
    } else {
      console.warn(`⚠️  WARNING: ${remaining} generations still have Supabase URLs`);
      console.log('   Manual review may be needed');
    }

  } catch (error: any) {
    console.error('❌ Update failed:', error.message);
    process.exit(1);
  }
}

updateStorageUrls()
  .then(() => {
    process.exit(0);
  })
  .catch((error) => {
    console.error('❌ Unexpected error:', error.message);
    process.exit(1);
  });
