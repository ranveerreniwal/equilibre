// ============================================================================
// lib/quotes.ts — searchable inspirational quotes database.
// ----------------------------------------------------------------------------
// Backed by lib/quotesData.ts (185 quotes across 9 categories: Sports,
// Science, Wisdom, Success, Wellbeing, Literature, Leadership, Perseverance,
// Focus) — searchable by text or author, filterable by category (see
// app/quotes.tsx).
// ============================================================================

import { QUOTES, QUOTE_CATEGORIES, Quote } from './quotesData';

export type { Quote };
export { QUOTES, QUOTE_CATEGORIES };

export function searchQuotes(query: string, category?: string | null): Quote[] {
  const q = query.trim().toLowerCase();
  return QUOTES.filter((quote) => {
    if (category && quote.category !== category) return false;
    if (!q) return true;
    return quote.text.toLowerCase().includes(q) || quote.author.toLowerCase().includes(q);
  });
}

// Which categories fit a focus area — used to personalize quote-of-the-day
// selection instead of picking from all 185 uniformly at random. A low
// recent mood always wins (comfort first), matching the same "gentle
// overrides progress" priority used in lib/adaptiveDifficulty.ts.
const AREA_CATEGORIES: Record<string, string[]> = {
  tobacco: ['Perseverance', 'Wisdom'],
  alcohol: ['Perseverance', 'Wellbeing'],
  mind: ['Wellbeing', 'Wisdom'],
  study: ['Focus', 'Success', 'Sports'], // Sports' discipline/training quotes fit academic grind too
  screen: ['Focus', 'Wisdom'],
};
const LOW_MOOD_THRESHOLD = 4; // out of 10, same threshold as adaptiveDifficulty's

function relevantCategories(focusAreas: string[], moodAvg: number | null): string[] {
  if (moodAvg !== null && moodAvg < LOW_MOOD_THRESHOLD) return ['Wellbeing'];
  const cats = new Set<string>();
  for (const area of focusAreas) {
    (AREA_CATEGORIES[area] ?? []).forEach((c) => cats.add(c));
  }
  return [...cats];
}

// Deterministic per calendar day, same quote all day — seeded by whole days
// since the Unix epoch (not day-of-month) so it doesn't repeat every 31
// days. Personalizes to the user's focus areas / recent mood when given;
// both are optional so any existing caller without them still gets the
// same plain date-seeded pick across the full 185-quote pool as before.
export function quoteOfTheDay(opts?: { focusAreas?: string[]; moodAvg?: number | null }): Quote {
  const categories = relevantCategories(opts?.focusAreas ?? [], opts?.moodAvg ?? null);
  const pool = categories.length ? QUOTES.filter((q) => categories.includes(q.category)) : QUOTES;
  const daysSinceEpoch = Math.floor(Date.now() / 86400000);
  return pool[daysSinceEpoch % pool.length];
}
