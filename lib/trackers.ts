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
export interface TobaccoState {
  quitDate: string | null;   // ISO date the streak started
  costPerDay: number;        // ₹/day, for money-saved
  bestStreakDays: number;
  relapses: number;
  locations: string[];       // trigger locations, user-editable
}
export const DEFAULT_TOBACCO: TobaccoState = {
  quitDate: null, costPerDay: 150, bestStreakDays: 0, relapses: 0,
  locations: ['Outside school', 'The café', 'Bus stop'],
};

export const ALCOHOL_KEY = 'eq_alcohol_v1';
export interface AlcoholState {
  weekLog: Record<string, 'free' | 'drink'>; // 'YYYY-MM-DD' -> outcome
  costPerDrink: number;
  calsPerDrink: number;
}
export const DEFAULT_ALCOHOL: AlcoholState = { weekLog: {}, costPerDrink: 300, calsPerDrink: 150 };

export const STUDY_KEY = 'eq_study_v1';
export interface StudyGoal { id: string; text: string; done: boolean; photoUri?: string; dueDate?: string; }
export interface Flashcard { id: string; front: string; back: string; }
export interface StudyState {
  goals: StudyGoal[];
  petSpecies: string; // PetSpecies from lib/PetAvatar, kept as string to avoid a circular import
  petNames: Record<string, string>; // per-species custom name
  focusMinutesToday: number;
  focusSessionsCount: number; // lifetime count, for badges (deepworker/focusfinisher)
  wheelSpinsCount: number;    // lifetime count, for the wheelspinner badge
  wheelSubjects: string[];
  flashcards: Flashcard[];
  flashcardsKnownCount: number; // lifetime "Got it" count, second study method's own tally
}
export const DEFAULT_STUDY: StudyState = {
  goals: [
    { id: 'g1', text: 'Complete one chapter', done: false },
    { id: 'g2', text: 'Revise for 30 minutes', done: false },
    { id: 'g3', text: 'Solve 20 practice questions', done: false },
  ],
  petSpecies: 'fox',
  petNames: {},
  focusMinutesToday: 0,
  focusSessionsCount: 0,
  wheelSpinsCount: 0,
  wheelSubjects: ['Math', 'Science', 'History', 'Language', 'Reading', 'Revision'],
  flashcards: [
    { id: 'fc1', front: 'What is the capital of France?', back: 'Paris' },
    { id: 'fc2', front: '7 × 8', back: '56' },
  ],
  flashcardsKnownCount: 0,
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

// Last successful PDF export, in epoch ms — gates re-downloading to once
// every 3 days (lib/pdf.ts).
export const PDF_LOCK_KEY = 'eq_pdf_lastdownload_v1';
export interface PdfLockState { lastDownloadAt: number | null }
export const DEFAULT_PDF_LOCK: PdfLockState = { lastDownloadAt: null };
