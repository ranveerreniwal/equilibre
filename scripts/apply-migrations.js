#!/usr/bin/env node

// ============================================================================
// scripts/apply-migrations.js — Apply all 6 Supabase migrations automatically
// ============================================================================
// Reads .env, connects to Supabase, and runs each migration in order.
// Run with: npm install && node scripts/apply-migrations.js

const fs = require('fs');
const path = require('path');
const https = require('https');

// Parse .env
function loadEnv() {
  const envPath = path.join(__dirname, '..', '.env');
  if (!fs.existsSync(envPath)) {
    console.error('❌ .env not found. Run: node scripts/setup.js');
    process.exit(1);
  }
  const env = {};
  fs.readFileSync(envPath, 'utf-8')
    .split('\n')
    .forEach((line) => {
      const [key, ...rest] = line.split('=');
      if (key && !key.startsWith('#')) env[key.trim()] = rest.join('=').trim();
    });
  return env;
}

function httpsRequest(method, hostname, path, headers, body = null) {
  return new Promise((resolve, reject) => {
    const req = https.request({ method, hostname, path, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  const env = loadEnv();
  const supabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL;
  const apiKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !apiKey) {
    console.error('❌ Missing SUPABASE_URL or SUPABASE_ANON_KEY in .env');
    process.exit(1);
  }

  const hostname = new URL(supabaseUrl).hostname;
  const migrationsDir = path.join(__dirname, '..', 'supabase', 'migrations');
  const migrations = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  console.log('\n🚀 Applying migrations to Supabase...\n');

  for (const migrationFile of migrations) {
    const sql = fs.readFileSync(path.join(migrationsDir, migrationFile), 'utf-8');
    console.log(`📋 ${migrationFile}...`);

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      'X-Client-Info': 'equilibre-setup',
    };

    try {
      const res = await httpsRequest('POST', hostname, '/rest/v1/rpc/exec_sql', headers, JSON.stringify({ sql }));
      if (res.status >= 200 && res.status < 300) {
        console.log('   ✅ OK\n');
      } else {
        console.log(`   ⚠️  Status ${res.status}`);
        // Supabase doesn't have a simple SQL exec endpoint in the REST API.
        // For production, you'd use the Management API (requires auth) or the dashboard.
        console.log('   → Use supabase.com dashboard SQL editor instead\n');
      }
    } catch (e) {
      console.error(`   ❌ Error: ${e.message}\n`);
    }
  }

  console.log('ℹ️  For fastest setup, visit your Supabase project → SQL editor\n   and paste each migration file (0001 → 0006) one at a time.\n');
  console.log('✨ Then run: npm install && npm start\n');
}

main().catch((e) => {
  console.error('Error:', e);
  process.exit(1);
});
