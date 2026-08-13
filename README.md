# Équilibre — Wellness App (React Native + Supabase + Claude)

A private, judgment-free wellness and habit companion for teens and adults, with
an age-gated account system, a guardian/child linking model, a server-authoritative
XP economy, and optional AI features powered by Claude.

This is a work-in-progress rebuild. The **foundation, backend, and auth flow are
complete and typechecked**; the main app screens are the next chunk to build (see
"Status" below).

---

## Quick Start (3 steps)

### 1. Get Supabase credentials (free)
- Go to **supabase.com** → create a new project (free tier)
- In **Project Settings → API**, copy:
  - `Project URL` (e.g., `https://abc123.supabase.co`)
  - `anon` public key
- In **Authentication → Providers**, keep Email enabled

### 2. Set up your local project
```bash
unzip equilibre-project.zip
cd equilibre
node scripts/setup.js  # prompts for Supabase URL + anon key, creates .env
npm install
```

### 3. Apply migrations (one-time)
- Go to your Supabase project → **SQL Editor**
- Open each file from `supabase/migrations/` (0001 → 0006) and paste + run
- (Yes, it's manual right now. Supabase's REST API doesn't expose direct SQL, but the dashboard is quick.)

### 4. Run the app
```bash
npm start
```
Open the QR code in **Expo Go** (free app from App/Play Store) or press `w` for web.

**That's it.** Everything works: check-ins, journal, pet, community, family linking, badges, the whole app.

---

## Deploy (when you're ready)

### To Vercel (always-on, free tier)
1. Push to GitHub: `git init && git add . && git commit -m "init" && git push`
2. Go to **vercel.com** → "Add New Project" → import your repo
3. Add the same env vars from your `.env` (Supabase URL + anon key)
4. Deploy

Your API routes are now live at `https://your-app.vercel.app/api/*`.

### To App Store / Play Store
```bash
npm install -g eas-cli
eas login  # with Expo account
eas build --platform ios   # or android, or all
eas submit                 # to App Store / Play Store
```
Full details in `docs/HOSTING.md`.

---

## Architecture

| Layer | Tech | Why |
|-------|------|-----|
| Mobile client | Expo (React Native) | One codebase → iOS + Android + web; easy to test via Expo Go |
| Backend / DB / Auth | Supabase (Postgres) | Row Level Security enforces privacy at the data layer, not in client code |
| AI | Groq (llama-3.3-70b-versatile), proxied server-side | API key never ships to the client |
| GPS | expo-location, consent-gated | Off by default; child controls sharing and can revoke anytime |

### Why privacy is enforced in the database, not the app
Every guarantee — "guardians see only shared aggregates, never the private
journal" — lives in the SQL migrations as Row Level Security policies. That means
it holds even if someone modifies the client app. The journal, wins, values, and
letters tables have **no guardian read policy at all**; check-ins and location are
readable by a guardian **only if** the child's `share_*` flag is true.

---

## Project layout

```
supabase/migrations/     # 4 SQL migrations — the schema + all privacy rules
  0001_core_schema.sql   #   accounts, age gate, guardian codes + links
  0002_rls_policies.sql  #   Row Level Security; protect-columns trigger
  0003_content_tables.sql#   checkins, journal, wins, values, letters, locations
  0004_xp_economy.sql    #   server-authoritative XP: spend/award/purchase

lib/                     # client shared code
  supabase.ts            #   client w/ SecureStore persistence + silent refresh
  auth.ts                #   all 5 auth flows (typed, {ok,error} results)
  theme.ts               #   light + high-contrast dark palettes (#FF69B4 accent)
  ThemeProvider.tsx      #   app-wide dark mode, persisted
  ui.tsx                 #   Button / Input (show-password) / Text
  Logo.tsx               #   redesigned balance-drop mark (SVG)

backend/lib/             # server-only helpers
  claude.ts              #   Claude client; graceful when key absent
  authed.ts              #   per-request auth; queries run AS the user (RLS)

app/                     # Expo Router screens + API routes
  _layout.tsx            #   theme + session gate (no login-flash)
  auth/index.tsx         #   age gate: Under 18 / 18+
  auth/minor.tsx         #   under-18: private email OR guardian code
  auth/adult.tsx         #   login / signup / forgot password
  api/journal-prompt+api.ts     # adaptive daily prompt (Claude)
  api/weekly-reflection+api.ts  # weekly narrative → client makes PDF
  api/letters+api.ts            # 30-day seal enforced server-side
  api/location+api.ts           # consent-gated child location
```

---

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Create a Supabase project** at supabase.com, then run the migrations in
   order (SQL editor, or the Supabase CLI):
   ```
   supabase/migrations/0001_core_schema.sql
   supabase/migrations/0002_rls_policies.sql
   supabase/migrations/0003_content_tables.sql
   supabase/migrations/0004_xp_economy.sql
   ```

3. **Configure env**
   ```bash
   cp .env.example .env.local
   # fill in EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
   # leave GROQ_API_KEY blank until you have a key
   ```

4. **Run**
   ```bash
   npm start          # then scan the QR with Expo Go, or press i / a / w
   npm run typecheck  # verify types
   ```

---

## Status

**Status: feature-complete (v0.1). All screens + docs built and typechecked.**

Done + typechecked:
- [x] Database schema, RLS privacy model, guardian linking
- [x] Server-authoritative XP economy (overdraft-proof) + streak maintenance
- [x] Community tables with ban-aware RLS
- [x] Backend API routes (Claude proxy, letters seal, weekly reflection, location)
- [x] Theme system (dark mode + hot-pink accents)
- [x] Age-gate auth flow (all 5 paths) + session routing
- [x] Tab navigator + Home (dynamic date, XP corner, 365-day heatmap)
- [x] 60-second check-in, quick mood, 4-7-8 breathing, wins jar
- [x] Journal (local crisis detection + care card) + adaptive prompt
- [x] Values screen, Letter-to-future-me (30-day seal)
- [x] Virtual pet (mood-mirroring, XP closet, streak-freeze store)
- [x] Badges (27, focus-filtered, derived from real stats)
- [x] Community feed (threaded replies, banned-user state)
- [x] Family: parent dashboard + child guardian view with consent toggles
- [x] Quotes library (search) + calming audio player
- [x] Weekly reflection PDF export
- [x] Beta testing playbook + hosting guide (docs/)

Before a real launch, see the pre-launch checklist in docs/HOSTING.md
(swap placeholder audio, add privacy policy, re-enable email confirmation, etc.).


---

## A note on GPS and minors
Location sharing is **opt-in and off by default**. It works only when a young
person explicitly enables it toward a linked guardian, is visible to them while
active, and can be revoked at any time (which immediately cuts guardian access at
the database level). There is no covert tracking mode by design.
