// ============================================================================
// lib/trackers.ts — shared storage keys, types, and defaults for the five
// focus-area local trackers. Both Home (tile summaries) and each focus-area
// screen read/write the SAME AsyncStorage key via these constants, so they
// never drift out of sync.
// ============================================================================

export const MYGOALS_KEY = 'eq_mygoals_v1';
export interface MyGoal { id: string; text: string; }
export const DEFAULT_MYGOALS: MyGoal[] = [];

export const SUPPORT_CONTACTS_KEY = 'eq_support_contacts_v1';
export interface SupportContact { id: string; name: string; phone: string; }
export const DEFAULT_SUPPORT_CONTACTS: SupportContact[] = [];

// User-written affirmations (Wisdom/quotes screen) — kept distinct from the
// built-in quote library, never mixed into it.
export const MY_AFFIRMATIONS_KEY = 'eq_my_affirmations_v1';
export interface MyAffirmation { id: string; text: string; author: string; createdAt: number; }
export const DEFAULT_MY_AFFIRMATIONS: MyAffirmation[] = [];

export const TOBACCO_KEY = 'eq_tobacco_v1';
// lat/lng are optional — a spot typed by hand (rather than dropped on the
// map picker) has a name only. Older installs may still have plain strings
// in AsyncStorage from before the map picker existed; normalizeLocations()
// in app/tobacco.tsx upgrades those to this shape on read.
export interface TriggerLocation { name: string; lat?: number; lng?: number }
// Shared between app/tobacco.tsx (manual add) and app/tobacco-location-picker.tsx
// (map add) so both enforce the exact same cap.
export const TOBACCO_LOCATION_LIMIT = 6;
export interface TobaccoState {
  quitDate: string | null;   // ISO date the streak started
  costPerDay: number;        // ₹/day, for money-saved
  bestStreakDays: number;
  relapses: number;
  locations: TriggerLocation[]; // trigger locations, user-editable
  // Real once-per-day affirmation log, keyed 'YYYY-MM-DD' -> true. Deliberately
  // NOT the source of the days-free streak (quitDate above stays authoritative,
  // since the sub-day recovery milestones — 20 min, 12h, 48h — need continuous
  // elapsed time, which a discrete daily log can't represent). This exists so
  // "Log smoke-free day" actually writes something on every tap instead of
  // showing a success toast for a no-op after the first one.
  checkIns: Record<string, true>;
  // Sum of every PAST completed streak's days, added to on relapse (before
  // quitDate resets) — never on the current in-progress streak, which is
  // already counted separately. app/tobacco.tsx adds the live streak's days
  // on top of this for the actual displayed lifetime total, so a relapse
  // never erases money/days already earned — research finding (teen
  // behavior-change app review, Aug 2026): a hard reset to zero is a
  // documented cause of streak abandonment ("the tools that were supposed
  // to support discipline made people want to give up altogether").
  lifetimeDaysFree: number;
}
export const DEFAULT_TOBACCO: TobaccoState = {
  quitDate: null, costPerDay: 150, bestStreakDays: 0, relapses: 0,
  locations: [], checkIns: {}, lifetimeDaysFree: 0,
};

export const ALCOHOL_KEY = 'eq_alcohol_v1';
export interface AlcoholState {
  weekLog: Record<string, 'free' | 'drink'>; // 'YYYY-MM-DD' -> outcome
  costPerDrink: number;
  calsPerDrink: number;
}
export const DEFAULT_ALCOHOL: AlcoholState = { weekLog: {}, costPerDrink: 300, calsPerDrink: 150 };

// Not in ORIGINAL.html — Vaping is tracked as its own screen (app/vaping.tsx),
// a deliberate addition beyond the original design. Same weekLog shape as
// alcohol (a real day-by-day log, not a fabricated streak), with pods/puffs
// as vaping's natural per-unit stat in place of alcohol's calories.
export const VAPE_KEY = 'eq_vape_v1';
export interface VapeState {
  weekLog: Record<string, 'free' | 'vape'>; // 'YYYY-MM-DD' -> outcome
  costPerPod: number;
  puffsPerPod: number;
}
export const DEFAULT_VAPE: VapeState = { weekLog: {}, costPerPod: 250, puffsPerPod: 200 };

export const STUDY_KEY = 'eq_study_v1';
// verified: true when the goal was completed by actually answering the
// verification questions (lib/useTaskVerification.tsx), false/undefined when
// "Skip these questions" was used instead — feeds the studystar badge.
export interface StudyGoal { id: string; text: string; done: boolean; dueDate?: string; xpAwarded?: boolean; verified?: boolean; }
// box/dueAt (research review, Aug 2026: spaced repetition is one of the
// most well-evidenced study techniques and this deck previously had none —
// just active recall cycled in a flat loop). Both optional so an existing
// install's cards (created before this) default to "due now" via `?? 1`/
// `?? 0` at the read site — see app/tabs/study.tsx — rather than needing a
// migration.
export interface Flashcard { id: string; front: string; back: string; box?: number; dueAt?: number; }
export interface StudyState {
  goals: StudyGoal[];
  // Keyed by 'YYYY-MM-DD' (todayKey()), same pattern as ScreenState.logs —
  // was a plain incrementing number that never reset, so the Fox's mood
  // read "studied today" as permanently true after the very first session.
  focusMinutesByDay: Record<string, number>;
  focusSessionsCount: number; // lifetime count, for badges (deepworker/focusfinisher)
  wheelSpinsCount: number;    // lifetime count, for the wheelspinner badge
  wheelSubjects: string[];
  flashcards: Flashcard[];
  flashcardsKnownCount: number; // lifetime "Got it" count, second study method's own tally
  // Deep Focus Lock's real end timestamp (epoch ms), persisted so the lock
  // survives a force-quit — plain component state meant the lock could be
  // trivially escaped by just killing and reopening the app. Also used to
  // compute time remaining from Date.now() rather than a decrementing
  // setInterval counter, so backgrounding the app doesn't distort duration.
  lockEndsAt: number | null;
}
export const DEFAULT_STUDY: StudyState = {
  goals: [
    { id: 'g1', text: 'Complete one chapter', done: false },
    { id: 'g2', text: 'Revise for 30 minutes', done: false },
    { id: 'g3', text: 'Solve 20 practice questions', done: false },
  ],
  focusMinutesByDay: {},
  focusSessionsCount: 0,
  wheelSpinsCount: 0,
  wheelSubjects: ['Math', 'Science', 'History', 'Language', 'Reading', 'Revision'],
  flashcards: [
    { id: 'fc1', front: 'What is the capital of France?', back: 'Paris' },
    { id: 'fc2', front: '7 × 8', back: '56' },
  ],
  flashcardsKnownCount: 0,
  lockEndsAt: null,
};

export const SCREEN_KEY = 'eq_screen_v1';
export interface ScreenState {
  logs: Record<string, number>; // 'YYYY-MM-DD' -> minutes
  missionDone: Record<string, boolean>;
}
export const DEFAULT_SCREEN: ScreenState = { logs: {}, missionDone: {} };

export const MIND_KEY = 'eq_mind_v1';
export interface MindState {
  lastMoodLabel: string | null;
  lastMoodAt: number | null;
  todaysAffirmation: { text: string; author: string } | null; // null = show quote-of-the-day
  moodCount: number; // lifetime count, for the moodmaster/moodtracker badges
}
export const DEFAULT_MIND: MindState = { lastMoodLabel: null, lastMoodAt: null, todaysAffirmation: null, moodCount: 0 };

// Local-only daily snapshot of Home's "Today's balance" %, so the ring can
// show a trailing comparison ("+4% vs your recent average") instead of just
// a flat number with nothing to compare it to. Never synced to the server —
// same local-first fallback pattern as the trackers above, and losing a few
// days of history here is low-stakes (it just means the comparison line
// waits for enough data again).
export const BALANCE_HISTORY_KEY = 'eq_balance_history_v1';
export interface BalanceHistoryState { days: Record<string, number> } // 'YYYY-MM-DD' -> overallPct
export const DEFAULT_BALANCE_HISTORY: BalanceHistoryState = { days: {} };

// Serendipitous Discovery (beta-testing UX pass, Aug 2026) — Home's
// occasional surprise card (a real past win, or a companion moment) rolls
// at most once per calendar day, tracked here so refocusing the tab all
// day doesn't re-roll or re-show it repeatedly.
export const SERENDIPITY_KEY = 'eq_serendipity_v1';
export interface SerendipityState { lastShownDay: string | null }
export const DEFAULT_SERENDIPITY: SerendipityState = { lastShownDay: null };

export const PREMIUM_KEY = 'eq_premium_v1';
export type PremiumPlan = 'free' | 'monthly' | 'yearly';
export interface PremiumState { plan: PremiumPlan }
export const DEFAULT_PREMIUM: PremiumState = { plan: 'free' };

// Badges whose condition can't be re-derived from a running total (e.g.
// "was the app open at night") need a persisted first-earned flag, or the
// badge flips back off as soon as the moment passes.
export const BADGES_KEY = 'eq_badges_v1';
export interface BadgesState { nightOwlEarned: boolean }
export const DEFAULT_BADGES: BadgesState = { nightOwlEarned: false };

// Which sections the weekly PDF export includes — real user control over
// the PDF's layout, not just a fixed template.
export const PDF_PREFS_KEY = 'eq_pdf_prefs_v1';
export interface PdfPrefsState {
  includeReflection: boolean;
  includeStats: boolean;
  includeWins: boolean;
}
export const DEFAULT_PDF_PREFS: PdfPrefsState = {
  includeReflection: true,
  includeStats: true,
  includeWins: true,
};

// How the app talks to the user — applied via lib/tone.ts's toneText() at
// the specific copy sites that have a gentle/direct variant written for
// them. Defaults to gentle, matching the app's baseline voice everywhere
// else that hasn't been given an explicit variant yet.
export const TONE_KEY = 'eq_tone_v1';
export type Tone = 'gentle' | 'direct';
export interface ToneState { tone: Tone }
export const DEFAULT_TONE: ToneState = { tone: 'gentle' };

// Which country's crisis helplines to show (lib/crisis.ts's REGION_HELPLINES)
// — app/support.tsx, app/journal.tsx, and lib/CrisisAccess.tsx all showed
// India-only numbers regardless of the user's actual location, with no way
// to change it. Defaults to 'IN' so nothing changes for anyone who hasn't
// touched Settings — the numbers already shown today stay exactly the same.
export const REGION_KEY = 'eq_region_v1';
export type RegionCode = 'IN' | 'US' | 'UK' | 'CA' | 'AU' | 'OTHER';
export interface RegionState { region: RegionCode }
export const DEFAULT_REGION: RegionState = { region: 'IN' };

// Two onboarding questions (app/onboarding.tsx) about why the user is here
// and what's helped before — not shown anywhere as a "profile," just read by
// lib/adaptiveDifficulty.ts (an initial Gentle bias for "nothing's worked
// before," until real data exists) and onboarding's own finish() (an initial
// Tone default). Local-only, not security-sensitive, same pattern as
// MIND_KEY.
export const ONBOARDING_CONTEXT_KEY = 'eq_onboarding_context_v1';
export type OnboardingMotivation = 'self' | 'trusted_person' | 'wake_up_call' | 'trying_again';
export type OnboardingPastHelp = 'checkins' | 'tracking' | 'reminders' | 'rewards' | 'fresh_start';
export interface OnboardingContextState {
  motivation: OnboardingMotivation | null;
  pastHelp: OnboardingPastHelp[];
}
export const DEFAULT_ONBOARDING_CONTEXT: OnboardingContextState = { motivation: null, pastHelp: [] };

// In-progress onboarding answers, saved on every step so the flow survives
// the app being killed mid-onboarding instead of restarting from step 0.
// Cleared once finish() actually completes. Local-only, not security-sensitive.
export const ONBOARDING_DRAFT_KEY = 'eq_onboarding_draft_v1';
export interface OnboardingDraft {
  step: number;
  name: string;
  selected: string[];
  motivation: OnboardingMotivation | null;
  pastHelp: OnboardingPastHelp[];
  selectedMood: number;
}
