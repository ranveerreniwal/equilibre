// ============================================================================
// lib/quotes.ts — searchable inspirational quotes database.
// ----------------------------------------------------------------------------
// A curated set of quotes from widely-respected figures across cultures and
// eras. Searchable by text OR author. Kept as data (not prose) so the screen can
// filter it instantly offline.
// ============================================================================

export interface Quote { text: string; author: string; }

export const QUOTES: Quote[] = [
  { text: 'The only way out is through.', author: 'Robert Frost' },
  { text: 'What lies behind us and what lies before us are tiny matters compared to what lies within us.', author: 'Ralph Waldo Emerson' },
  { text: 'You must be the change you wish to see in the world.', author: 'Mahatma Gandhi' },
  { text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
  { text: 'In the middle of difficulty lies opportunity.', author: 'Albert Einstein' },
  { text: 'The wound is the place where the light enters you.', author: 'Rumi' },
  { text: 'Very little is needed to make a happy life; it is all within yourself.', author: 'Marcus Aurelius' },
  { text: 'No one can make you feel inferior without your consent.', author: 'Eleanor Roosevelt' },
  { text: 'Turn your wounds into wisdom.', author: 'Oprah Winfrey' },
  { text: 'The mind is everything. What you think you become.', author: 'Buddha' },
  { text: 'We are what we repeatedly do. Excellence, then, is not an act, but a habit.', author: 'Aristotle' },
  { text: 'Fall seven times, stand up eight.', author: 'Japanese Proverb' },
  { text: 'Happiness can be found even in the darkest of times, if one only remembers to turn on the light.', author: 'J.K. Rowling' },
  { text: 'You have power over your mind, not outside events. Realize this, and you will find strength.', author: 'Marcus Aurelius' },
  { text: 'The best way out is always through.', author: 'Helen Keller' },
  { text: 'Do what you can, with what you have, where you are.', author: 'Theodore Roosevelt' },
  { text: 'When we are no longer able to change a situation, we are challenged to change ourselves.', author: 'Viktor Frankl' },
  { text: 'The only person you are destined to become is the person you decide to be.', author: 'Ralph Waldo Emerson' },
  { text: 'Peace comes from within. Do not seek it without.', author: 'Buddha' },
  { text: 'Courage is not the absence of fear, but the triumph over it.', author: 'Nelson Mandela' },
  { text: 'Everything you can imagine is real.', author: 'Pablo Picasso' },
  { text: 'You are never too old to set another goal or to dream a new dream.', author: 'C.S. Lewis' },
  { text: 'Believe you can and you are halfway there.', author: 'Theodore Roosevelt' },
  { text: 'What we achieve inwardly will change outer reality.', author: 'Plutarch' },
  { text: 'It is not length of life, but depth of life.', author: 'Ralph Waldo Emerson' },
  { text: 'Try to be a rainbow in someone else\'s cloud.', author: 'Maya Angelou' },
  { text: 'The privilege of a lifetime is to become who you truly are.', author: 'Carl Jung' },
  { text: 'And still, I rise.', author: 'Maya Angelou' },
  { text: 'Nothing is impossible. The word itself says "I\'m possible!"', author: 'Audrey Hepburn' },
  { text: 'Whatever you are, be a good one.', author: 'Abraham Lincoln' },
  { text: 'Start where you are. Use what you have. Do what you can.', author: 'Arthur Ashe' },
  { text: 'The journey of a thousand miles begins with one step.', author: 'Lao Tzu' },
  { text: 'He who has a why to live can bear almost any how.', author: 'Friedrich Nietzsche' },
  { text: 'Act as if what you do makes a difference. It does.', author: 'William James' },
  { text: 'The best time to plant a tree was 20 years ago. The second best time is now.', author: 'Chinese Proverb' },
  { text: 'Our greatest glory is not in never falling, but in rising every time we fall.', author: 'Confucius' },
  { text: 'Keep your face always toward the sunshine and shadows will fall behind you.', author: 'Walt Whitman' },
  { text: 'You cannot swim for new horizons until you have courage to lose sight of the shore.', author: 'William Faulkner' },
  { text: 'Life is 10% what happens to us and 90% how we react to it.', author: 'Charles R. Swindoll' },
  { text: 'The greatest weapon against stress is our ability to choose one thought over another.', author: 'William James' },
];

export function searchQuotes(query: string): Quote[] {
  const q = query.trim().toLowerCase();
  if (!q) return QUOTES;
  return QUOTES.filter((quote) =>
    quote.text.toLowerCase().includes(q) || quote.author.toLowerCase().includes(q),
  );
}

export function quoteOfTheDay(): Quote {
  const idx = new Date().getDate() % QUOTES.length;
  return QUOTES[idx];
}
