import { Client } from 'pg';
import * as dotenv from 'dotenv';

dotenv.config();

const INSFORGE_API_URL = process.env.INSFORGE_API_URL;

if (!INSFORGE_API_URL) {
  console.error('❌ Error: INSFORGE_API_URL is required in .env file');
  process.exit(1);
}

// Get Insforge PostgreSQL connection from docker
const pgClient = new Client({
  host: 'localhost',
  database: 'insforge',
  user: 'postgres',
  password: 'postgres',
  port: 5432
});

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
    await pgClient.connect();
    console.log('✅ Connected to Insforge PostgreSQL\n');

    // Get Supabase URL pattern from existing data
    const sampleResult = await pgClient.query(`
      SELECT input::text as sample
      FROM public.generations
      WHERE input::text LIKE '%supabase.co/storage%'
      LIMIT 1
    `);

    if (sampleResult.rows.length === 0) {
      console.log('ℹ️  No Supabase storage URLs found in database');
      return;
    }

    // Extract Supabase project ID from sample URL
    const sampleUrl = sampleResult.rows[0].sample;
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
    const countResult = await pgClient.query(`
      SELECT
        COUNT(*) FILTER (WHERE input::text LIKE $1) as input_urls,
        COUNT(*) FILTER (WHERE output::text LIKE $1) as output_urls
      FROM public.generations
    `, [`%${supabaseStorageUrl}%`]);

    const { input_urls, output_urls } = countResult.rows[0];
    console.log(`📊 Found:`);
    console.log(`   - ${input_urls} generations with Supabase URLs in input`);
    console.log(`   - ${output_urls} generations with Supabase URLs in output\n`);

    // UNIVERSAL UPDATE: Use regex_replace on entire JSONB column
    // This replaces ALL occurrences of Supabase URLs in ANY field within the JSONB
    // Pattern matches URLs in objects (followed by ") AND arrays (followed by ", or ])
    console.log('⏳ Universally updating ALL URLs in input column...');
    const inputResult = await pgClient.query(`
      UPDATE public.generations
      SET input = regexp_replace(
        input::text,
        '${supabaseStorageUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^/]+)/([^"\\]]+)',
        '${insforgeStorageUrl.replace(/\$/g, '$$$$')}\\1/objects/\\2',
        'g'
      )::jsonb
      WHERE input::text LIKE $1
    `, [`%${supabaseStorageUrl}%`]);

    console.log(`   ✅ Updated ${inputResult.rowCount} records in input column\n`);

    console.log('⏳ Universally updating ALL URLs in output column...');
    const outputResult = await pgClient.query(`
      UPDATE public.generations
      SET output = regexp_replace(
        output::text,
        '${supabaseStorageUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^/]+)/([^"\\]]+)',
        '${insforgeStorageUrl.replace(/\$/g, '$$$$')}\\1/objects/\\2',
        'g'
      )::jsonb
      WHERE output::text LIKE $1
    `, [`%${supabaseStorageUrl}%`]);

    console.log(`   ✅ Updated ${outputResult.rowCount} records in output column\n`);

    // Verify no Supabase URLs remain
    const remainingResult = await pgClient.query(`
      SELECT COUNT(*) as remaining
      FROM public.generations
      WHERE input::text LIKE $1 OR output::text LIKE $1
    `, [`%${supabaseStorageUrl}%`]);

    const remaining = parseInt(remainingResult.rows[0].remaining);

    if (remaining === 0) {
      console.log('✅ All Supabase storage URLs have been updated!');
      console.log('\n📋 Summary:');
      console.log(`   - Input records updated: ${inputResult.rowCount}`);
      console.log(`   - Output records updated: ${outputResult.rowCount}`);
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
  } finally {
    await pgClient.end();
  }
}

updateStorageUrls();
