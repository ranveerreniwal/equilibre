# Équilibre — Hosting & Deployment Guide

This walks you from a working local project to something your testers (and later,
real users) can use. Three parts: **Supabase** (database + auth), **the app**
(Expo), and **the API routes** (which need a server). You can do the first two
without spending anything.

---

## 0. What talks to what

```
  Expo app (phones)  ──►  Supabase  (Postgres, Auth, RLS)
        │
        └──►  /api/* routes  ──►  Claude API (optional)
                              └─►  Supabase (as the signed-in user)
```

The app talks to Supabase directly for most reads/writes (RLS keeps it safe).
The `/api/*` routes exist for the things that must run on a server: sealing
letters, the AI journal prompt + weekly reflection, and consent-gated location.

---

## 1. Supabase (do this first)

1. Create a project at supabase.com (free tier is fine to start).
2. In the SQL editor, run each migration in order, **0001 → 0006**, from
   `supabase/migrations/`. Each is plain SQL; paste and run one at a time.
3. In **Project Settings → API**, copy:
   - `Project URL`
   - `anon` public key
4. In **Authentication → Providers**, keep Email enabled. For beta you may want
   to turn **off** "Confirm email" so testers can sign in instantly (turn it back
   on before any real launch).

That's the whole backend data layer. RLS is defined in the migrations, so the
privacy rules are enforced by the database itself, not by app code.

---

## 2. Environment variables

Copy `.env.example` to `.env` and fill it in:

```
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

The `EXPO_PUBLIC_` prefix means these are safe to ship in the app bundle (the
anon key is designed to be public; RLS is what protects data).

**Server-only** (do NOT prefix with `EXPO_PUBLIC_`), added later when you want AI:

```
ANTHROPIC_API_KEY=sk-ant-...
```

Until that key exists, journal prompts and weekly reflections automatically use
built-in fallbacks — nothing breaks.

---

## 3. Running for beta (no deploy needed)

The simplest path for friends-and-family testing:

```
npm install
npm start
```

Then share the QR code / link; testers open it in **Expo Go**. This runs the app
*and* the API routes on your machine via Expo's dev server. Good enough for a
first round of testing while you're around to keep it running.

Note: because the API routes run on your dev server here, testers can only use
AI features / letters / location while your `npm start` is running and reachable.
For always-on, do step 4.

---

## 4. Deploying the app + API routes (always-on)

This project uses Expo Router, whose API routes deploy as serverless functions.
**Vercel** is the smoothest host.

1. Push the project to a Git repo (GitHub is fine).
2. In Vercel, "Add New Project" → import the repo.
3. Framework preset: **Expo** (or "Other" if not offered). Build command
   `npx expo export`, output directory `dist`.
4. Add environment variables in Vercel's project settings:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_ANON_KEY`
   - `ANTHROPIC_API_KEY` (optional, server-only — add when ready for AI)
5. Deploy. Your API routes are now live at `https://your-app.vercel.app/api/*`.

Point the app at that origin for API calls when you build it for the stores
(see step 5). During Expo Go testing, relative `/api/*` paths resolve to the dev
server automatically.

---

## 5. Building real installable apps (when you're ready)

Use **EAS Build** (Expo Application Services):

```
npm install -g eas-cli
eas login
eas build:configure
eas build --platform ios       # or android, or all
```

- **Android:** produces an `.aab`/`.apk` you can share directly or submit to Play.
- **iOS:** requires an Apple Developer account ($99/yr) to install on real devices
  or submit to TestFlight. `eas submit` handles store upload.

Set the API base URL for production builds so the app calls your deployed
`/api/*` (Vercel) rather than a dev server. A common approach is an
`EXPO_PUBLIC_API_BASE_URL` env var read where the app builds its fetch paths.

---

## 6. Adding Claude (AI) later

When you want adaptive journal prompts and AI-written weekly reflections:

1. Get an API key from console.anthropic.com.
2. Add `ANTHROPIC_API_KEY` to your server host (Vercel env vars), **not** the app.
3. Redeploy. The `backend/lib/claude.ts` client picks it up automatically; the
   fallbacks stop being used. No app update needed.

---

## 7. Pre-launch checklist (beyond beta)

- [ ] Turn email confirmation back **on** in Supabase Auth.
- [ ] Review Supabase RLS policies in the dashboard (they come from the
      migrations, but confirm nothing was changed by hand).
- [ ] Swap the placeholder audio URLs in `app/tabs/audio.tsx` for your own hosted
      loops or bundled assets you have rights to.
- [ ] Add a real privacy policy — especially covering the under-18 flow and
      location. Because location is opt-in, child-controlled, and revocable, and
      journals are never shared, you have a strong story to tell here; write it
      down plainly for parents.
- [ ] Set rate limits / spend caps on your Anthropic key if AI is on.
- [ ] Test a full parent+teen linking flow on real devices one more time.

---

## Where things live (quick map)

| Concern | File(s) |
|---|---|
| DB schema, privacy, XP, streak, community | `supabase/migrations/0001–0006` |
| Auth flows | `lib/auth.ts`, `app/auth/*` |
| Server Claude client (graceful without key) | `backend/lib/claude.ts` |
| Per-request auth respecting RLS | `backend/lib/authed.ts` |
| API routes | `app/api/*` |
| Screens | `app/tabs/*` |
| Shared logic (actions, pet, family, badges, quotes, pdf) | `lib/*` |
