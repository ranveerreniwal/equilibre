// ============================================================================
// lib/quotes.ts — searchable inspirational quotes database.
// ----------------------------------------------------------------------------
// Backed by lib/quotesData.ts (185 quotes across 9 categories: Sports,
// Science, Wisdom, Success, Wellbeing, Literature, Leadership, Perseverance,
// Focus) — searchable by text or author, filterable by category (see
// app/tabs/quotes.tsx).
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

// Deterministic per calendar day, same quote all day — seeded by whole days
// since the Unix epoch (not day-of-month) so it doesn't repeat every 31 days.
export function quoteOfTheDay(): Quote {
  const daysSinceEpoch = Math.floor(Date.now() / 86400000);
  return QUOTES[daysSinceEpoch % QUOTES.length];
}
