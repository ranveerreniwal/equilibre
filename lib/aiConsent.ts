// ============================================================================
// lib/aiConsent.ts — explicit consent gate for sending journal/wellness text
// to Anthropic (Claude), addressing H1/H2 from the security audit: journal
// text and full weekly wellness summaries (mood, wins, streak, task
// reflections) were being sent to a third party with no consent mechanism
// at all — a real problem for an app whose users may be minors (COPPA,
// GDPR Art. 6 both expect an affirmative choice here, not silence).
// ----------------------------------------------------------------------------
// Decided once, remembered after that — not a repeated interruption. Declining
// doesn't lose the feature: every AI-backed route already has a genuine
// non-AI template/fallback (this app's own working rule — "AI features get
// working NON-AI fallbacks"), so a decline just always takes that path
// instead of ever attempting the Claude call.
//
// The choice is recorded server-side (migration 0055's ai_data_consent
// column + record_ai_consent() RPC), not just in local device storage —
// each AI-backed route (journal-prompt, weekly-reflection,
// verification-questions) checks that column itself rather than trusting
// anything the client sends, so this is a real enforcement point, not just
// a UI speed bump. Local storage here is purely a "have we already asked"
// cache for the prompt below — it is never itself the source of truth.
// ============================================================================

import { getJSON, setJSON } from './localStore';
import { supabase } from './supabase';

const AI_CONSENT_KEY = 'eq_ai_consent_v1';

interface AiConsentState {
  decided: boolean;
  granted: boolean;
}
const DEFAULT_AI_CONSENT: AiConsentState = { decided: false, granted: false };

export async function getAiConsent(): Promise<AiConsentState> {
  return getJSON(AI_CONSENT_KEY, DEFAULT_AI_CONSENT);
}

// Records the choice server-side FIRST, and only caches "decided" locally
// once that succeeds — if the RPC fails (offline, etc.), local state stays
// undecided so the user gets asked again next time instead of the app
// silently believing a choice was saved when the server never got it.
// Returns whether the write actually succeeded.
export async function setAiConsent(granted: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('record_ai_consent', { p_granted: granted });
  if (error) return false;
  await setJSON(AI_CONSENT_KEY, { decided: true, granted });
  return true;
}

type ConfirmFn = (
  title: string,
  message: string | undefined,
  buttons: { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }[],
) => void;

// Call from an interactive moment (the user tapping something that would
// trigger an AI call) — prompts once if undecided, then remembers. For
// non-interactive call sites (a PDF export running in the background),
// use getAiConsent() directly instead and accept its current value; showing
// a consent dialog mid-export would be worse UX than just defaulting to the
// safe (no AI) choice until the user decides via one of the interactive spots.
export async function ensureAiConsent(confirm: ConfirmFn): Promise<boolean> {
  const state = await getAiConsent();
  if (state.decided) return state.granted;

  return new Promise((resolve) => {
    confirm(
      'Use AI for this?',
      'This sends your journal text or wellness summary to Anthropic (Claude) to generate a personal response. You can say no and still get a warm, non-AI version instead — nothing is lost either way. You can change this later in Profile.',
      [
        // Awaited, not fire-and-forget — the caller makes its API request
        // immediately after this resolves, and that request checks the
        // server-recorded value, so the write has to land before resolving
        // or a same-instant race could read the old (undecided) state.
        { text: 'Not now', style: 'cancel', onPress: () => { setAiConsent(false).finally(() => resolve(false)); } },
        { text: 'Yes, use AI', onPress: () => { setAiConsent(true).then((ok) => resolve(ok)); } },
      ],
    );
  });
}
