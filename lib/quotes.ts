// ============================================================================
// lib/quotes.ts — searchable inspirational quotes database.
// ----------------------------------------------------------------------------
// The exact 30 quotes from ORIGINAL.html's QUOTES array, verbatim (not a
// different curated set) — searchable by text or author, and filterable by
// author via a pill row (see app/tabs/quotes.tsx).
// ============================================================================

export interface Quote { text: string; author: string; }

export const QUOTES: Quote[] = [
  { text: 'The best way out is always through.', author: 'Robert Frost' },
  { text: 'You must do the things you think you cannot do.', author: 'Eleanor Roosevelt' },
  { text: 'Fall seven times, stand up eight.', author: 'Japanese Proverb' },
  { text: 'What lies behind us and what lies before us are tiny matters compared to what lies within us.', author: 'Ralph Waldo Emerson' },
  { text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
  { text: 'Almost everything will work again if you unplug it for a few minutes, including you.', author: 'Anne Lamott' },
  { text: 'You are under no obligation to be the same person you were five minutes ago.', author: 'Alan Watts' },
  { text: 'Nothing is worth more than this day.', author: 'Johann Wolfgang von Goethe' },
  { text: 'Very little is needed to make a happy life; it is all within yourself, in your way of thinking.', author: 'Marcus Aurelius' },
  { text: 'We suffer more often in imagination than in reality.', author: 'Seneca' },
  { text: 'The wound is the place where the light enters you.', author: 'Rumi' },
  { text: 'What you seek is seeking you.', author: 'Rumi' },
  { text: 'No mud, no lotus.', author: 'Thich Nhat Hanh' },
  { text: 'Feelings come and go like clouds in a windy sky. Conscious breathing is my anchor.', author: 'Thich Nhat Hanh' },
  { text: 'Between stimulus and response there is a space. In that space is our power to choose our response.', author: 'Viktor Frankl' },
  { text: 'Turn your wounds into wisdom.', author: 'Oprah Winfrey' },
  { text: 'You have power over your mind — not outside events. Realize this, and you will find strength.', author: 'Marcus Aurelius' },
  { text: 'Do what you can, with what you have, where you are.', author: 'Theodore Roosevelt' },
  { text: 'The journey of a thousand miles begins with a single step.', author: 'Lao Tzu' },
  { text: 'When I let go of what I am, I become what I might be.', author: 'Lao Tzu' },
  { text: 'Happiness is not something ready made. It comes from your own actions.', author: 'Dalai Lama' },
  { text: 'Everything you can imagine is real.', author: 'Pablo Picasso' },
  { text: 'Start where you are. Use what you have. Do what you can.', author: 'Arthur Ashe' },
  { text: 'Courage doesn\'t always roar. Sometimes it is the quiet voice at day\'s end saying, I will try again tomorrow.', author: 'Mary Anne Radmacher' },
  { text: 'Self-care is how you take your power back.', author: 'Lalah Delia' },
  { text: 'Rest and self-care are so important. You cannot serve from an empty vessel.', author: 'Eleanor Brownn' },
  { text: 'Almost everything will be okay if you just keep breathing and keep going.', author: 'Unknown' },
  { text: 'You don\'t have to control your thoughts. You just have to stop letting them control you.', author: 'Dan Millman' },
  { text: 'Progress, not perfection.', author: 'Anonymous' },
  { text: 'Be gentle with yourself. You are doing the best you can.', author: 'Anonymous' },
];

export function searchQuotes(query: string, author?: string | null): Quote[] {
  const q = query.trim().toLowerCase();
  return QUOTES.filter((quote) => {
    if (author && quote.author !== author) return false;
    if (!q) return true;
    return quote.text.toLowerCase().includes(q) || quote.author.toLowerCase().includes(q);
  });
}

export function quoteAuthors(): string[] {
  return [...new Set(QUOTES.map((q) => q.author))].sort();
}

export function quoteOfTheDay(): Quote {
  const idx = new Date().getDate() % QUOTES.length;
  return QUOTES[idx];
}
