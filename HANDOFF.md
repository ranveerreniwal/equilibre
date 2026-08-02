# Équilibre — Handoff Notes (2026-07-30)

Bare React Native / Expo app. See `CLAUDE.md` for the full project brief (design
reference, tokens, screen roadmap, commands). This file covers **what changed
in the most recent working session** and what still needs attention.

## ⚠️ Nothing here is committed yet

Every change below is sitting **uncommitted** in the working tree, on top of
commit `1b895ce`. Run `git status` / `git diff` before doing anything else —
review and commit (or discard) these before pulling more changes or handing
the repo off further.

```
27 files changed, 262 insertions(+), 461 deletions(-)
```

24 files modified, 3 files deleted. Full list at the bottom.

---

## What changed

### 1. Level-up animation (`lib/LevelUpOverlay.tsx`)
Petals-forming-a-number celebration shown when a user crosses a level
boundary. Went through several rounds of feedback:
- Backdrop was only 55% opaque, so it washed out to grey on light screens —
  now 96% opaque, reads as a real dark stage regardless of theme.
- Petals were flat ellipses — now an actual cherry-blossom silhouette
  (rounded base, notched tip) with radial-gradient shading.
- Convergence felt loose/chaotic — burst distance and per-petal rotation
  both cut down significantly, and the converge easing switched from
  in-out to ease-out so petals decelerate cleanly into place instead of
  tumbling into position.

No other files depend on this change beyond the component itself.

### 2. Streak calendar bug (`lib/useProfile.ts`, `lib/MonthCalendar.tsx`, `app/tabs/index.tsx`)
**Real bug, not cosmetic.** The Home screen's streak calendar was filling in
days based on *any* logged activity (check-ins + wins + journal entries,
a leftover from an older heatmap design) instead of the actual current
streak. The number next to it ("N day streak") came from a different,
correct source — so the two could visibly disagree (e.g. several unrelated
days highlighted while the streak count read 0).

Fix: `useProfile()` now fetches `last_streak_day` alongside `streak` and
derives the exact set of consecutive days the streak covers client-side —
no extra network queries needed (this actually *removed* three redundant
table queries that existed only to feed the old, wrong behavior).

**No DB migration needed** — `last_streak_day` already existed on
`profiles`, it just wasn't being selected.

### 3. Full-app screen audit (24 files)
Went through all 30 screens (live simulator pass + code sweep) and fixed
everything actionable that came out of it:

- **2 clipping bugs**: the Level/XP card and the Tobacco/Technology
  "recovery" checklists ran text behind the fixed crisis-access button
  (bottom-right on every screen). Added the same `paddingRight` reservation
  other screens already use.
- **Theme-token drift** (the big one): ~15 files used fixed `colors.*`
  constants where theme-aware `palette.*` tokens should've been used, so
  highlights/checkmarks/prices stayed light-mode-pink even in dark/sunset/
  midnight themes. `onboarding.tsx` was the worst offender (3 whole steps).
  Left alone anywhere the fixed color is genuinely intentional (dark cards,
  prestige-gold badges, category-logo chips — these are documented as such
  in the surrounding comments).
- **3 dead screens deleted**: `app/breathing.tsx`, `app/mood.tsx`,
  `app/wins.tsx` — all unreachable, superseded by inline versions built into
  `app/tabs/mind.tsx`. Confirmed zero references before deleting.
- **Accessibility**: added `accessibilityLabel`/`accessibilityRole` to every
  icon-only remove/search/filter button that was missing them (6 files +
  the shared `Avatar` component in `lib/ui.tsx`).
- **Loading/error states**: `badges.tsx`, `family.tsx`, `journal.tsx`,
  `report.tsx` could all show their "empty" copy either before a fetch
  resolved or after it silently failed — indistinguishable from a
  genuinely-new account. All four now show a spinner while loading and a
  distinct "couldn't load — retry" state on failure.
- Misc cleanup: unused imports, a hand-rolled card style replaced with the
  shared `Card` component, Sign-out button variant unified between
  `settings.tsx` and `tabs/profile.tsx` (was primary in one, ghost in the
  other).

---

## Known issues — flagged, not fixed

Found during testing, **not resolved this session** — need a real
investigation, not a guess:

1. **`NativeAnimatedModule` callback leak.** Metro logs show a recurring
   warning: *"Excessive number of pending callbacks: 501…"*, almost
   entirely `startAnimatingNode` callbacks that never get acknowledged by
   native code. This piles up over a session and is the most likely
   explanation for animation-timing flakiness (deep links/animations firing
   late or inconsistently). Something is leaking native-driver animated
   nodes on unmount — worth checking `lib/SpinWheel.tsx`, the breathing
   animation in `app/tabs/mind.tsx`, and pet trick animations
   (`lib/petSystem/`) for a loop that isn't cleaned up.
2. **Repeated `TypeError: Network request failed`** in the logs, many in a
   row. Could be a genuine retry-loop bug (e.g. calming-sounds tracks
   retrying without backoff) rather than a one-off simulator network
   hiccup — worth checking with real device network conditions.
3. **Fox pet component is 833 modules** to lazy-load on its own
   (`lib/petSystem/registry.ts`), which took over a second to bundle in dev
   mode. The blank-fallback-circle flash this caused is fixed (now shows the
   species emoji while loading), but the underlying bundle size for a single
   pet species is worth a look — likely pulling in something heavy
   transitively.

---

## Files touched this session

**Modified (24):**
```
app/alcohol.tsx
app/audio.tsx
app/badges.tsx
app/family.tsx
app/journal.tsx
app/letter.tsx
app/onboarding.tsx
app/premium.tsx
app/quotes.tsx
app/report.tsx
app/screen.tsx
app/settings.tsx
app/support.tsx
app/tabs/community.tsx
app/tabs/index.tsx
app/tabs/mind.tsx
app/tabs/profile.tsx
app/tabs/study.tsx
app/tobacco-location-picker.tsx
app/tobacco.tsx
lib/LevelUpOverlay.tsx
lib/MonthCalendar.tsx
lib/ui.tsx
lib/useProfile.ts
```

**Deleted (3):**
```
app/breathing.tsx
app/mood.tsx
app/wins.tsx
```

## Verifying

```
npx tsc                      # typecheck — clean as of this handoff
npx expo run:ios             # full rebuild if native/font changes
npx expo start --dev-client  # JS-only reload loop
```

No automated test suite in this project currently — everything above was
verified via typecheck + live simulator screenshots against `ORIGINAL.html`.
