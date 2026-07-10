// ============================================================================
// lib/badges.ts — achievement definitions + unlock evaluation.
// ----------------------------------------------------------------------------
// Badges are grouped by "focus area" so the UI can filter them. Unlock status
// is DERIVED from real stats (streak, counts, xp) read from the server — we
// never store a separate "unlocked" flag that could drift from reality.
// ============================================================================

export type Focus = 'mindfulness' | 'consistency' | 'habits' | 'wellness' | 'social';

export interface BadgeDef {
  key: string;
  name: string;
  glyph: string;
  focus: Focus;
  // Returns true when earned, given the user's stats.
  earned: (s: BadgeStats) => boolean;
  hint: string;
}

export interface BadgeStats {
  xp: number;
  streak: number;
  checkins: number;
  wins: number;
  journalEntries: number;
  posts: number;
  breathingSessions: number;
  valuesSet: boolean;
  lettersSealed: number;
  accessoriesOwned: number;
}

export const BADGES: BadgeDef[] = [
  // Mindfulness
  { key: 'first_checkin', name: 'First Steps', glyph: '👣', focus: 'mindfulness', earned: s => s.checkins >= 1, hint: 'Complete your first check-in' },
  { key: 'checkin_10', name: 'Present', glyph: '🌼', focus: 'mindfulness', earned: s => s.checkins >= 10, hint: '10 check-ins' },
  { key: 'checkin_50', name: 'Grounded', glyph: '🧘', focus: 'mindfulness', earned: s => s.checkins >= 50, hint: '50 check-ins' },
  { key: 'breathe_1', name: 'First Breath', glyph: '🫧', focus: 'mindfulness', earned: s => s.breathingSessions >= 1, hint: 'Finish a breathing session' },
  { key: 'breathe_20', name: 'Calm Keeper', glyph: '🌬️', focus: 'mindfulness', earned: s => s.breathingSessions >= 20, hint: '20 breathing sessions' },
  { key: 'values_set', name: 'Know Thyself', glyph: '🎯', focus: 'mindfulness', earned: s => s.valuesSet, hint: 'Write your values' },
  { key: 'journal_1', name: 'Dear Diary', glyph: '📔', focus: 'mindfulness', earned: s => s.journalEntries >= 1, hint: 'Write a journal entry' },
  { key: 'journal_25', name: 'Reflective', glyph: '🪞', focus: 'mindfulness', earned: s => s.journalEntries >= 25, hint: '25 journal entries' },

  // Consistency
  { key: 'streak_3', name: 'Getting Going', glyph: '🌱', focus: 'consistency', earned: s => s.streak >= 3, hint: '3-day streak' },
  { key: 'streak_7', name: 'One Week', glyph: '🔥', focus: 'consistency', earned: s => s.streak >= 7, hint: '7-day streak' },
  { key: 'streak_30', name: 'One Month', glyph: '🌟', focus: 'consistency', earned: s => s.streak >= 30, hint: '30-day streak' },
  { key: 'streak_100', name: 'Centurion', glyph: '💯', focus: 'consistency', earned: s => s.streak >= 100, hint: '100-day streak' },
  { key: 'streak_365', name: 'A Full Year', glyph: '🎆', focus: 'consistency', earned: s => s.streak >= 365, hint: '365-day streak' },

  // Habits
  { key: 'letter_1', name: 'Time Traveler', glyph: '💌', focus: 'habits', earned: s => s.lettersSealed >= 1, hint: 'Seal a letter to your future self' },
  { key: 'letter_5', name: 'Pen Pal', glyph: '✉️', focus: 'habits', earned: s => s.lettersSealed >= 5, hint: '5 sealed letters' },
  { key: 'wins_1', name: 'First Win', glyph: '🏆', focus: 'habits', earned: s => s.wins >= 1, hint: 'Log your first win' },
  { key: 'wins_25', name: 'Winning Streak', glyph: '🥇', focus: 'habits', earned: s => s.wins >= 25, hint: '25 wins' },
  { key: 'wins_100', name: 'Champion', glyph: '👑', focus: 'habits', earned: s => s.wins >= 100, hint: '100 wins' },

  // Wellness
  { key: 'xp_100', name: 'Rising', glyph: '⭐', focus: 'wellness', earned: s => s.xp >= 100, hint: 'Earn 100 XP' },
  { key: 'xp_500', name: 'Thriving', glyph: '✨', focus: 'wellness', earned: s => s.xp >= 500, hint: 'Earn 500 XP' },
  { key: 'xp_1000', name: 'Flourishing', glyph: '💫', focus: 'wellness', earned: s => s.xp >= 1000, hint: 'Earn 1,000 XP' },
  { key: 'xp_5000', name: 'Radiant', glyph: '🌈', focus: 'wellness', earned: s => s.xp >= 5000, hint: 'Earn 5,000 XP' },
  { key: 'closet_1', name: 'Dress Up', glyph: '🎀', focus: 'wellness', earned: s => s.accessoriesOwned >= 1, hint: 'Buy a pet accessory' },
  { key: 'closet_all', name: 'Fashionista', glyph: '👗', focus: 'wellness', earned: s => s.accessoriesOwned >= 4, hint: 'Own all accessories' },

  // Social
  { key: 'post_1', name: 'Hello World', glyph: '👋', focus: 'social', earned: s => s.posts >= 1, hint: 'Make your first post' },
  { key: 'post_10', name: 'Community Voice', glyph: '💬', focus: 'social', earned: s => s.posts >= 10, hint: '10 posts' },
];

export const FOCUS_LABELS: Record<Focus | 'all', string> = {
  all: 'All',
  mindfulness: 'Mindfulness',
  consistency: 'Consistency',
  habits: 'Habits',
  wellness: 'Wellness',
  social: 'Social',
};
