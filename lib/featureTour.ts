// ============================================================================
// lib/featureTour.ts — shared content for the feature tour shown once during
// signup (app/onboarding.tsx, step 1) and revisitable any time afterward
// (app/tour.tsx, linked from Settings). One list, two places it's read from,
// so the two never drift apart.
// ============================================================================

import { IconName } from './icons';

export interface TourFeature {
  key: string;
  icon: IconName;
  title: string;
  desc: string;
}

export const TOUR_FEATURES: TourFeature[] = [
  { key: 'home', icon: 'home', title: 'Home', desc: "Today's balance ring, your streak calendar, and your five focus areas at a glance." },
  { key: 'mind', icon: 'mind', title: 'Mind', desc: 'Guided breathing, mood check-ins, a private journal, affirmations, and calming sounds.' },
  { key: 'study', icon: 'study', title: 'Study', desc: 'Pomodoro and deep-focus timers, flashcards, and your companion pet cheering you on.' },
  { key: 'pets', icon: 'paw', title: 'Pets', desc: 'Hatch eggs, grow a collection, and trade pets with other users.' },
  { key: 'community', icon: 'community', title: 'Community', desc: "An anonymous peer feed to share wins and support others going through the same thing." },
  { key: 'you', icon: 'you', title: 'You', desc: 'Profile, badges, family connections, and every setting — all in one place.' },
];
