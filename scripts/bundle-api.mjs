// ============================================================================
// scripts/bundle-api.mjs — pre-bundles backend/routes/*.ts into standalone
// CommonJS functions under api/*.js for Vercel deployment.
// ----------------------------------------------------------------------------
// Vercel's zero-config Node function builder does NOT follow/bundle relative
// imports that reach outside the /api directory when a custom buildCommand +
// outputDirectory are set (this project's setup, since the real "build" is
// `expo export`, not a framework Vercel auto-detects) — it just transpiles
// each entry file in isolation, leaving `import`/`export` statements to
// Node's default CommonJS loader, which can't parse them at all
// ("SyntaxError: Unexpected token 'export'"). esbuild here inlines the
// entire dependency graph (backend/routes + backend/lib) into one flat CJS
// file per route ahead of time, so Vercel has nothing left to resolve.
//
// backend/routes/*.ts stays the single source of truth either way — Expo
// Router's own dev-server bundler (Metro) already handles cross-file
// imports fine via app/api/*+api.ts's thin re-exports, so only the Vercel
// side needs this extra step.
//
// Output is gitignored (api/*.js) — regenerated on every `vercel-build`,
// same as dist/ from `expo export`.
// ============================================================================

import { build } from 'esbuild';
import { readdirSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const routesDir = path.join(root, 'backend', 'routes');
const outDir = path.join(root, 'api');

mkdirSync(outDir, { recursive: true });

const routeFiles = readdirSync(routesDir).filter((f) => f.endsWith('.ts'));

for (const file of routeFiles) {
  const name = file.replace(/\.ts$/, '');
  await build({
    entryPoints: [path.join(routesDir, file)],
    outfile: path.join(outDir, `${name}.js`),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['@supabase/supabase-js'],
    logLevel: 'info',
  });
}

console.log(`Bundled ${routeFiles.length} API route(s) into ${path.relative(root, outDir)}/`);
