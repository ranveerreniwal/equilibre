// ============================================================================
// backend/lib/distortionTemplates.ts — non-AI fallback for the Cognitive
// Distortion Catcher (backend/routes/distortion-catcher.ts). Same role as
// verificationTemplates.ts: a real, working result when AI isn't
// configured/consented/rate-limited/unsafe, not a degraded placeholder.
// ----------------------------------------------------------------------------
// A small, deliberately simple keyword heuristic across the standard CBT
// distortion categories. Never forces a match — if nothing clearly fits,
// returns nulls (matches the AI prompt's own "don't force one" instruction),
// since a wrong guess is worse than no guess for something this personal.
// ============================================================================

export interface DistortionResult {
  distortion: string | null; // machine key, e.g. 'catastrophizing'
  distortionName: string | null; // display name, e.g. 'Catastrophizing'
  reframe: string | null;
}

interface Rule { key: string; name: string; pattern: RegExp; reframe: string }

const RULES: Rule[] = [
  {
    key: 'catastrophizing',
    name: 'Catastrophizing',
    pattern: /\b(ruined|disaster|the\s+worst|can'?t\s+handle|everything('s|\s+is)\s+(over|ruined)|it'?s\s+all\s+over)\b/i,
    reframe: "This feels huge right now — but try asking: what's the most likely outcome here, not just the worst one you can imagine?",
  },
  {
    key: 'overgeneralization',
    name: 'Overgeneralization',
    pattern: /\b(always|never|every\s+time|everyone|no\s*one|nobody)\b/i,
    reframe: 'One moment doesn’t have to define the whole pattern. Is "always" or "never" really true here, or does it just feel that way right now?',
  },
  {
    key: 'should_statements',
    name: 'Should statements',
    pattern: /\b(i\s+should|i\s+must|i\s+have\s+to|supposed\s+to)\b/i,
    reframe: 'Notice the "should" — where did that rule come from? Would you hold a friend to that exact same standard?',
  },
  {
    key: 'mind_reading',
    name: 'Mind reading',
    pattern: /\b(they\s+(probably\s+)?think|everyone\s+thinks|(he|she|they)\s+must\s+think|people\s+think\s+i)\b/i,
    reframe: "You can't actually know what someone else is thinking. What's the real evidence for this, versus what you're assuming?",
  },
  {
    key: 'labeling',
    name: 'Labeling',
    pattern: /\bi'?m\s+(such\s+a\s+|a\s+)?(failure|stupid|worthless|loser|idiot|useless)\b/i,
    reframe: "This is a hard moment, not a fixed fact about who you are. What would you say to a friend who said this about themselves?",
  },
];

export function catchDistortion(text: string): DistortionResult {
  for (const rule of RULES) {
    if (rule.pattern.test(text)) {
      return { distortion: rule.key, distortionName: rule.name, reframe: rule.reframe };
    }
  }
  return { distortion: null, distortionName: null, reframe: null };
}

export function isValidDistortionResult(v: unknown): v is DistortionResult {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  const okField = (x: unknown) => x === null || typeof x === 'string';
  return okField(r.distortion) && okField(r.distortionName) && okField(r.reframe);
}
