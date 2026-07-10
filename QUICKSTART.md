# Équilibre — 5-Minute Quick Start

## Before you start
Have a GitHub account (free) and 5 minutes. That's it.

## Step 1: Create a Supabase project (2 min)
1. Go to **supabase.com** → click "New project"
2. Give it a name, set a password, create
3. Wait for it to spin up (~2 min)
4. Go to **Settings → API** and copy:
   - **Project URL** (blue box, looks like `https://abc123.supabase.co`)
   - **anon public** key (in the same Settings panel)
5. Paste both into a text file for step 2

## Step 2: Setup your local app (2 min)
```bash
# Extract and enter the project
unzip equilibre-project.zip
cd equilibre

# Run the setup wizard (it asks for your Supabase URL + key)
node scripts/setup.js

# Install dependencies
npm install
```

## Step 3: Apply migrations (1 min, manual but quick)
1. Open your Supabase project in a new tab
2. Go to **SQL Editor**
3. For each file in `supabase/migrations/` (start with `0001_core_schema.sql`):
   - Copy the entire file
   - Paste into the SQL editor
   - Hit the blue **Run** button
   - Move to the next file
4. Do this for all 6 files in order (0001 → 0006)

**That's it. Seriously.**

## Step 4: Run the app
```bash
npm start
```

A QR code appears. Open it in **Expo Go** (free app) on your phone, or press `w` for web.

## You now have
✅ Full working app (16 screens)  
✅ Database + auth  
✅ Check-in, journal, pet, community, badges, quotes, audio, family linking  
✅ Dark mode  
✅ XP economy, streak tracking  

## Want to deploy? (optional, skip for now)
When you're ready to share with friends without running `npm start`:
- Push to GitHub: `git init && git add . && git commit -m "init" && git push`
- Go to **vercel.com** → import your GitHub repo → add same env vars → done
- Your app is live at a public URL

## Questions?
- `docs/HOSTING.md` — full deployment guide (Vercel, App Store, Play Store, AI setup)
- `docs/BETA_PLAYBOOK.md` — testing guide
- `README.md` — architecture details
