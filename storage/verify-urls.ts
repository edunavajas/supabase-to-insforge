import * as dotenv from 'dotenv';
import fetch from 'node-fetch';

dotenv.config();

const INSFORGE_API_URL = process.env.INSFORGE_API_URL;
const INSFORGE_API_KEY = process.env.INSFORGE_API_KEY;

async function executeSQL(query: string) {
  const response = await fetch(`${INSFORGE_API_URL}/api/database/advance/rawsql/unrestricted`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${INSFORGE_API_KEY}`
    },
    body: JSON.stringify({ query, params: [] })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`SQL failed: ${error.message}`);
  }

  return response.json();
}

async function checkUrls() {
  console.log('🔍 Checking database URLs...\n');

  // Sample records with URLs
  const sample = await executeSQL(`
    SELECT id,
           SUBSTRING(input::text, 1, 200) as input_sample,
           SUBSTRING(output::text, 1, 200) as output_sample
    FROM public.generations
    WHERE input::text LIKE '%storage%' OR output::text LIKE '%storage%'
    LIMIT 3
  `);

  console.log('📋 Sample records:');
  const rows = sample.rows || sample || [];
  rows.forEach((row: any, i: number) => {
    console.log(`\n   Record ${i+1}:`);
    console.log(`   Input: ${row.input_sample}`);
    console.log(`   Output: ${row.output_sample}`);
  });

  // Count totals
  const counts = await executeSQL(`
    SELECT
      COUNT(*) FILTER (WHERE input::text LIKE '%supabase.co%') as supabase_input,
      COUNT(*) FILTER (WHERE input::text LIKE '%insforge.app%') as insforge_input,
      COUNT(*) FILTER (WHERE output::text LIKE '%supabase.co%') as supabase_output,
      COUNT(*) FILTER (WHERE output::text LIKE '%insforge.app%') as insforge_output,
      COUNT(*) as total
    FROM public.generations
  `);

  console.log('\n\n📊 URL counts:');
  const countRows = counts.rows || counts || [];
  if (countRows[0]) {
    const c = countRows[0];
    console.log(`   Total generations: ${c.total}`);
    console.log(`   Supabase URLs in input: ${c.supabase_input}`);
    console.log(`   Insforge URLs in input: ${c.insforge_input}`);
    console.log(`   Supabase URLs in output: ${c.supabase_output}`);
    console.log(`   Insforge URLs in output: ${c.insforge_output}`);
  }
}

checkUrls()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌', err.message);
    process.exit(1);
  });
