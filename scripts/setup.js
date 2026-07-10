#!/usr/bin/env node

// ============================================================================
// scripts/setup.js — Interactive setup wizard for Équilibre
// ============================================================================
// Prompts for Supabase URL and anon key, creates .env, and optionally runs
// the migration applier. Run with: node scripts/setup.js

const readline = require('readline');
const fs = require('fs');
const path = require('path');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

function prompt(question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => resolve(answer.trim()));
  });
}

async function main() {
  console.log('\n🌸 Équilibre Setup Wizard\n');
  console.log('This will help you configure your Supabase connection.\n');

  const supabaseUrl = await prompt('Supabase Project URL (e.g., https://abc123.supabase.co): ');
  if (!supabaseUrl.startsWith('https://')) {
    console.error('❌ URL must start with https://');
    process.exit(1);
  }

  const anonKey = await prompt('Supabase anon public key: ');
  if (anonKey.length < 30) {
    console.error('❌ Key seems too short. Check Project Settings → API.');
    process.exit(1);
  }

  const apiKey = await prompt(
    'Anthropic API key (optional, press Enter to skip): '
  );

  // Create or overwrite .env
  const envContent = `EXPO_PUBLIC_SUPABASE_URL=${supabaseUrl}
EXPO_PUBLIC_SUPABASE_ANON_KEY=${anonKey}
${apiKey ? `ANTHROPIC_API_KEY=${apiKey}` : '# ANTHROPIC_API_KEY=sk-ant-... (add later for AI features)'}
`;

  fs.writeFileSync(path.join(__dirname, '..', '.env'), envContent);
  console.log('\n✅ .env created!\n');

  const runMigrations = await prompt(
    'Would you like to apply migrations to Supabase now? (y/n): '
  );
  rl.close();

  if (runMigrations.toLowerCase() === 'y') {
    console.log(
      '\n📋 Next: run: npm install && node scripts/apply-migrations.js\n'
    );
  } else {
    console.log(
      '\n📋 When ready, apply migrations:\n   1. Go to supabase.com → your project → SQL editor\n   2. Paste each file from supabase/migrations/ (0001 → 0006) and run\n   3. Or run: npm install && node scripts/apply-migrations.js\n'
    );
  }

  console.log('✨ Then run: npm start\n');
}

main().catch((e) => {
  console.error('Setup error:', e);
  process.exit(1);
});
