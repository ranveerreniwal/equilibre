# Équilibre — Beta Testing Playbook

A friendly, structured way for close testers (friends, family, a few teens and a
few parents) to try the app and give useful feedback. Aim for 5–10 testers, a
mix of both account types, over about a week.

---

## Before you invite testers

1. Make sure the app runs for you first (`npm start`, open in Expo Go).
2. Confirm your Supabase project has all migrations applied (0001–0006).
3. Decide whether AI features are on. If `ANTHROPIC_API_KEY` is set, journal
   prompts and the weekly PDF use Claude; if not, they use built-in fallbacks —
   both are fine for beta. Tell testers which mode they're in.
4. Share the Expo Go link (or a build) plus the one-page "How to start" below.

---

## How to start (share this with testers)

> 1. Open the link in **Expo Go** (install it from the App/Play Store first).
> 2. On the welcome screen, pick **Under 18** or **18 and above** honestly.
> 3. Create an account. (Under-18 testers: you can either use a guardian code
>    from a parent tester, or make a private account.)
> 4. Explore! Try to use it for a few minutes a day for a week.
> 5. Jot down anything confusing, broken, or delightful.

---

## Test scenarios (the checklist)

Ask each tester to run through the ones relevant to their account type and note
**pass / fail / confusing** for each.

### Everyone
- [ ] Sign up works and lands on the Home screen
- [ ] Home greeting shows my name and today's real date
- [ ] My XP shows in the top-right and goes up after actions
- [ ] 60-second check-in saves (mood slider, goal, one sentence)
- [ ] Quick mood log works
- [ ] Breathing exercise runs the full 4-7-8 cycle and feels calming
- [ ] Wins jar: adding a win fills the jar and lists it
- [ ] Journal saves; today's prompt appears
- [ ] Values screen saves and reloads my text
- [ ] Letter to future me seals and shows a 30-day countdown
- [ ] Pet reflects my recent mood; buying an accessory works and deducts XP
- [ ] Trying to buy something I can't afford is blocked with a clear message
- [ ] Badges screen shows earned/locked and the focus filter works
- [ ] Quotes search finds by both words and author
- [ ] Calming sounds play and stop
- [ ] Dark mode toggle flips the whole app; text stays readable everywhere
- [ ] Community: I can post and reply; replies thread under the right post
- [ ] Weekly PDF export produces a shareable file
- [ ] Log out and back in — my data is still there

### Under-18, linked (used a guardian code)
- [ ] Family tab shows my guardian's name
- [ ] I can toggle what I share (streak, check-ins, location)
- [ ] Turning **location on** asks device permission first
- [ ] My journal is NOT anywhere in what I share

### Under-18, private (email signup, no code)
- [ ] Family tab clearly says my account is private and no one is linked

### Adult / guardian
- [ ] I can generate a guardian code
- [ ] After a linked child joins, they appear under "Connected accounts"
- [ ] I only see what the child chose to share
- [ ] If the child shared location, I can view their last location
- [ ] If the child shared nothing, I see a message respecting that — no data

---

## The "please try to break it" section

Encourage testers to poke edges:
- Submit empty forms — do they get a calm error, not a crash?
- Tap buttons twice quickly — any double-posts?
- Go offline mid-action — does it fail gracefully?
- Type a very long journal entry / letter — does it save?

---

## Feedback form (keep it short)

Ask each tester to send back:
1. **One thing that confused you.**
2. **One thing that broke** (what you did → what happened).
3. **One thing you liked.**
4. On a scale of 1–5, how calm/kind did the app feel?
5. Would you use it again next week? Why / why not?

Collect these in a single doc or sheet. Look for patterns — if 3+ people trip on
the same thing, fix that first.

---

## A note on the sensitive bits

- **Crisis card:** a couple of testers can gently verify it appears when distress
  words are typed in the journal, and that it feels supportive, not alarming, and
  never blocks writing. Please treat this feature with care.
- **Location:** confirm with a parent+teen pair that it's clearly opt-in, the teen
  can see it's on, and turning it off immediately stops the parent from seeing it.
