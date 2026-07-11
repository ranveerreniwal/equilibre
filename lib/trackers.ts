// ============================================================================
// lib/trackers.ts — shared storage keys, types, and defaults for the five
// focus-area local trackers. Both Home (tile summaries) and each focus-area
// screen read/write the SAME AsyncStorage key via these constants, so they
// never drift out of sync.
// ============================================================================

export const CHALLENGES_KEY = 'eq_challenges_v1';
export interface Challenge { id: string; text: string; done: boolean; addedAt: number; }
export const DEFAULT_CHALLENGES: Challenge[] = [
  { id: 'c1', text: 'Drink enough water', done: false, addedAt: 0 },
  { id: 'c2', text: 'Spend 15 min outdoors', done: false, addedAt: 0 },
  { id: 'c3', text: 'Take a 10-min screen break', done: false, addedAt: 0 },
];

export const MYGOALS_KEY = 'eq_mygoals_v1';
export interface MyGoal { id: string; text: string; }
export const DEFAULT_MYGOALS: MyGoal[] = [];

export const SUPPORT_CONTACTS_KEY = 'eq_support_contacts_v1';
export interface SupportContact { id: string; name: string; phone: string; }
export const DEFAULT_SUPPORT_CONTACTS: SupportContact[] = [];

export const TOBACCO_KEY = 'eq_tobacco_v1';
export interface TobaccoState {
  quitDate: string | null;   // ISO date the streak started
  costPerDay: number;        // ₹/day, for money-saved
  bestStreakDays: number;
  relapses: number;
}
export const DEFAULT_TOBACCO: TobaccoState = { quitDate: null, costPerDay: 150, bestStreakDays: 0, relapses: 0 };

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
