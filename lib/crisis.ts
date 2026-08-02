// ============================================================================
// lib/crisis.ts — local, un-logged crisis keyword detection.
// ----------------------------------------------------------------------------
// Scans journal text ON DEVICE for phrases suggesting acute distress. This runs
// locally and is never sent anywhere; its only effect is to gently surface
// support resources. It is deliberately conservative and NOT a diagnosis — it
// errs toward showing kindness and options, not toward blocking or alarming.
// ============================================================================

const PATTERNS: RegExp[] = [
  /\bkill(ing)?\s+myself\b/i,
  /\bend(ing)?\s+(it|my life)\b/i,
  /\bsuicid/i,
  /\bwant\s+to\s+die\b/i,
  /\bself[-\s]?harm/i,
  /\bhurt(ing)?\s+myself\b/i,
  /\bno\s+reason\s+to\s+(live|go on)\b/i,
  /\bcan'?t\s+go\s+on\b/i,
];

export function detectCrisis(text: string): boolean {
  return PATTERNS.some((re) => re.test(text));
}

// A short, warm set of resources. These are widely-published lines; the app
// shows them as options, never as a wall. Matches ORIGINAL.html's Support
// screen exactly (India-focused, same numbers) so the app doesn't show two
// different, unreconciled helpline lists depending which screen you're on.
export interface Helpline { name: string; contact: string; note: string; }

export const HELPLINES: Helpline[] = [
  { name: 'iCall', contact: 'Call 9152987821', note: 'Free, confidential' },
  { name: 'Vandrevala Foundation', contact: 'Call 1860 2662 345', note: '24/7' },
  { name: 'AASRA', contact: 'Call 9820466726', note: '24/7' },
];

// Region picker (Settings → Region, lib/trackers.ts's REGION_KEY). Verified
// official national lines, same rigor as HELPLINES above — not a guessed
// number. Covers the regions with a real, single national line simple enough
// to hardcode; everywhere else still gets GLOBAL_HELPLINE_DIRECTORY.
export const REGION_HELPLINES: Record<'IN' | 'US' | 'UK' | 'CA' | 'AU', Helpline[]> = {
  IN: HELPLINES,
  US: [{ name: '988 Suicide & Crisis Lifeline', contact: 'Call or text 988', note: 'Free, 24/7' }],
  UK: [{ name: 'Samaritans', contact: 'Call 116 123', note: 'Free, 24/7' }],
  CA: [{ name: '988 Suicide Crisis Helpline', contact: 'Call or text 988', note: 'Free, 24/7' }],
  AU: [{ name: 'Lifeline Australia', contact: 'Call 13 11 14', note: '24/7' }],
};

export const REGIONS: { code: 'IN' | 'US' | 'UK' | 'CA' | 'AU' | 'OTHER'; label: string }[] = [
  { code: 'IN', label: 'India' },
  { code: 'US', label: 'United States' },
  { code: 'UK', label: 'United Kingdom' },
  { code: 'CA', label: 'Canada' },
  { code: 'AU', label: 'Australia' },
  { code: 'OTHER', label: 'Somewhere else' },
];

export function helplinesForRegion(region: string): Helpline[] {
  return (REGION_HELPLINES as Record<string, Helpline[]>)[region] ?? [];
}

// Identity & Culture Spaces — real, verified organizations serving LGBTQ+
// people and people from specific ethnic/cultural backgrounds, who often
// face pressures the generic crisis lines above aren't built around. Same
// rigor as HELPLINES/REGION_HELPLINES: verified official contact details,
// not invented or guessed. A starting set, not exhaustive — chosen to cover
// both this app's original India audience and the international regions the
// Region setting now supports.
export interface CultureResource { name: string; contact: string; note: string; url?: string; }

export const CULTURE_RESOURCES: CultureResource[] = [
  { name: 'The Trevor Project', contact: 'Call 1-866-488-7386 or text START to 678-678', note: 'LGBTQ+ crisis support, 24/7 (US)' },
  { name: 'Humsafar Trust', contact: 'Call 022-26673800', note: 'LGBTQ+ support & counselling (India), Mon-Sat 10am-8pm' },
  { name: 'The Steve Fund Crisis Text Line', contact: 'Text STEVE to 741741', note: 'Culturally trained crisis support for young people of color, 24/7' },
  { name: 'Asian Mental Health Collective', contact: 'asianmhc.org', note: 'Therapist directory & community support for the Asian community', url: 'https://www.asianmhc.org' },
];

// International fallback for anyone outside the regions above —
// findahelpline.com is ThroughLine's verified directory of real crisis lines
// in 175+ countries (verified accurate as of this writing, not a guessed URL).
export const GLOBAL_HELPLINE_DIRECTORY = {
  label: 'Outside these regions? Find local help',
  url: 'https://findahelpline.com',
};
