import bcrypt from 'bcryptjs';

/**
 * Test: Can we directly transfer bcrypt hashes from Supabase to Insforge?
 *
 * This test verifies that:
 * 1. Supabase's bcrypt hashes work with Node.js bcryptjs
 * 2. The hash format is portable (self-describing)
 */

async function testPasswordCompatibility() {
  console.log('🧪 Testing bcrypt password compatibility\n');

  // Step 1: Create a test password and hash it (simulating Supabase)
  const testPassword = 'MySecurePassword123!';
  console.log('1️⃣  Creating test password hash...');
  const supabaseStyleHash = await bcrypt.hash(testPassword, 10);
  console.log(`   Password: ${testPassword}`);
  console.log(`   Hash: ${supabaseStyleHash}\n`);

  // Step 2: Verify the hash (simulating Insforge login)
  console.log('2️⃣  Verifying hash with bcrypt.compare()...');
  const isValid = await bcrypt.compare(testPassword, supabaseStyleHash);
  console.log(`   Result: ${isValid ? '✅ VALID' : '❌ INVALID'}\n`);

  // Step 3: Test with actual Supabase hash format
  console.log('3️⃣  Testing with real Supabase hash format...');
  // This is an actual bcrypt hash for password "test123"
  const realSupabaseHash = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
  const realPassword = 'test123';

  const isRealValid = await bcrypt.compare(realPassword, realSupabaseHash);
  console.log(`   Password: ${realPassword}`);
  console.log(`   Supabase Hash: ${realSupabaseHash}`);
  console.log(`   Result: ${isRealValid ? '✅ VALID' : '❌ INVALID'}\n`);

  // Step 4: Analyze hash structure
  console.log('4️⃣  Analyzing bcrypt hash structure...');
  const parts = supabaseStyleHash.split('$');
  console.log(`   Algorithm: $${parts[1]} (bcrypt variant)`);
  console.log(`   Cost factor: ${parts[2]} (2^${parts[2]} = ${Math.pow(2, parseInt(parts[2]))} iterations)`);
  console.log(`   Salt: ${parts[3].substring(0, 22)} (embedded in hash)`);
  console.log(`   Hash: ${parts[3].substring(22)} (actual hash value)\n`);

  // Step 5: Final verdict
  console.log('📋 Final Verdict:');
  if (isValid && isRealValid) {
    console.log('   ✅ Bcrypt hashes ARE portable between Supabase and Insforge');
    console.log('   ✅ Passwords can be directly transferred without re-hashing');
    console.log('   ✅ Users can login with their original passwords');
  } else {
    console.log('   ❌ Compatibility issue detected');
  }
}

testPasswordCompatibility().catch(console.error);
