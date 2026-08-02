// ============================================================================
// lib/pastWins.ts — surface the user's OWN logged wins at meaningful moments
// (craving support, low mood, struggling states) instead of a generic
// affirmation. Real, user-authored text only — never fabricated, and never
// shown at all if the user hasn't logged any wins yet (cold start = silence,
// not a fake win).
// ----------------------------------------------------------------------------
// wins (supabase) has no focus-area column, so "same focus area where
// possible" is a best-effort keyword match against the win's own text, not a
// stored category. Falls back to the single most recent win when nothing
// area-specific matches — still a real win, just not area-matched.
// ============================================================================

import { listWins } from './actions';

export type WinFocusArea = 'tobacco' | 'alcohol' | 'vaping' | 'mind' | 'study' | 'screen';

const AREA_KEYWORDS: Record<WinFocusArea, RegExp> = {
  tobacco: /smok|cigarette|nicotine|vape|craving|quit/i,
  alcohol: /drink|alcohol|sober|mocktail/i,
  // Checked before 'tobacco' below in practice would still match ("vape" is
  // in tobacco's pattern too, kept for its own screen's existing behavior)
  // — this one's more specific so a genuinely vaping-worded win still
  // surfaces as vaping-relevant rather than tobacco-relevant.
  vaping: /vap|e-cig|pod|juul|nicotine/i,
  study: /stud|exam|homework|assignment|focus session|class|grade/i,
  screen: /phone|screen|scroll|notification|social media/i,
  mind: /feel|mood|calm|breath|journal|grateful/i,
};

export interface PastWin { id: string; text: string; created_at: string }

// Picks one real win, preferring one whose text matches the given focus
// area; falls back to the user's single most recent win of any kind; null
// if they have no wins logged yet at all.
export async function pickRelevantWin(area?: WinFocusArea): Promise<PastWin | null> {
  const res = await listWins();
  if (!res.ok || res.data.length === 0) return null;
  if (area) {
    const pattern = AREA_KEYWORDS[area];
    const match = res.data.find((w) => pattern.test(w.text));
    if (match) return match;
  }
  return res.data[0]; // listWins orders newest-first
}
