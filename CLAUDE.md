# Équilibre — React Native wellness/habit app

## What this is
Bare React Native app (NOT Expo Router). Runs on the iOS simulator via `npx expo run:ios`.
Backend: Supabase (auth + Postgres), already connected and working. Nav: React Navigation.
The environment is fully set up (Homebrew, Ruby, CocoaPods, fonts). The app builds and runs.

## THE DESIGN REFERENCE — match it faithfully
`ORIGINAL.html` in this project root is my original design and the source of truth for
colors, fonts, layout, copy, icons, and screen structure. The current app diverged from it
and must be restored to match. Always pull exact SVG paths, hex values, and copy from
ORIGINAL.html — do not approximate or invent.

## Design tokens (in lib/theme.ts)
Colors: cream #FFF6FA, blush #FFEAF2, blush-deep #FFD9E8, pink #FF9EC1, rose #FF5C93,
rose-deep #E0407A, ink #1A0E14, mauve #9C5C77, mauve-soft #C98BA5, good #38B48B.
Fonts: Fraunces (headings, serif), Plus Jakarta Sans (body), IBM Plex Mono (dates/labels).
Nine static .ttf files are already in assets/fonts/:
Fraunces-Regular/Medium/SemiBold, PlusJakartaSans-Regular/Medium/SemiBold/Bold,
IBMPlexMono-Regular/Medium.

## Component styling (from ORIGINAL.html)
- card: white bg, 1px solid var(--line) border, 22px radius, 20px padding
- card.tint: blush bg, blush-deep border
- tile: white, 1px border, 20px radius, 16px padding; colored logo box 40x40 radius 13
- btn: rose fill, white text, 16px radius, 16px padding, bold
- btn.ghost: white bg, ink text, 1.5px border
- section-lbl: mono, 11px, mauve, uppercase, letter-spacing
- mini: mono, 11px, mauve

## Bottom tabs
Six tabs: Home · Mind · Study · Pets · Community · You. The first five match the
original's exact SVG icon paths (house, heart, book, people, person); Pets is a
deliberate addition beyond the original design spec (confirmed via explicit
instruction — do not remove or move it under You without asking first, that's
already been tried and reverted once). White bar, 1px top border, active = rose,
inactive = mauve-soft.
Keep the existing Journal and Family screens reachable from the "You" (profile)
screen — NOT as their own tabs.

## Screen roadmap (rebuild to match ORIGINAL.html, one at a time)
1. Fonts — load via expo-font in app/_layout.tsx, gate render until loaded, update theme.ts
2. Bottom tab bar — five tabs above, exact SVG icons
3. Home (s-home): "Bonjour, [name]." header + streak badge + avatar; "Today's balance"
   triple ring (%); "Your streak" as a REAL month calendar (month header, S M T W T F S
   initials, date number in each cell, streak days filled rose, today ringed); five focus
   areas (Tobacco, Alcohol, Emotional wellbeing, Academics 2x2 + Technology full-width);
   "Today's challenges" checkboxes (persist to AsyncStorage); three bottom buttons:
   "Generate today's challenges (AI)", "+ Add a challenge manually", "View this week's report"
4. Mind (s-mind): moods, breathing (4-7-8), grounding, affirmations, music player
5. Study (s-study): academic goals
6. Tobacco (s-tobacco): days free, money saved, craving support box
7. Alcohol (s-alcohol): free days, money/calories saved
8. Technology (s-screen): screen-time
9. Report (s-report): weekly report / trends
10. Profile / You: profile + entry points to Journal, Pet, Family, settings
11. Community (s-peer): anonymous feed
12. Support (s-support): help resources

## Working rules
- Work ONE screen at a time. Run `npx tsc` (typecheck) before moving to the next.
- Custom fonts / native module changes need `npx expo run:ios` (full rebuild), not just reload.
- JS-only changes: `npx expo start --dev-client` then reload is enough.
- AI features get working NON-AI fallbacks — a Groq key is configured (backend/lib/ai.ts), but every AI route must still degrade cleanly without one.
- Show me each change before running a build. Commit to git before large changes.
- Match ORIGINAL.html's copy and structure; don't add or rename features on your own.

## Commands
- npx expo run:ios            # build + run on simulator (needed after native/font changes)
- npx expo start --dev-client # JS reload loop
- npx tsc                     # typecheck
- Supabase project ref: mwaioinkoqlfnxdnsalr
