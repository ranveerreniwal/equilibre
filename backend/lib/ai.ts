// ============================================================================
// backend/lib/ai.ts — server-side AI client, now Groq instead of Gemini
// (Gemini's key authenticated but was issued with 0 free-tier quota and
// stayed that way; Groq's key was tested live against its real API and
// actually has usable quota). Same call shape as before — callAI(userContent,
// opts) -> ClaudeResult-shaped result — so the existing 3 call sites
// (journal-prompt, weekly-reflection, verification-questions) needed zero
// changes. Extended with an optional `history` for the newer multi-turn
// features (Conversational Journaling, Relationship Lab) that need more than
// one exchange — a plain OpenAI-style messages array, since Groq's API is
// OpenAI-compatible.
// ----------------------------------------------------------------------------
// This module runs ONLY on the server (Expo API routes / edge functions). The
// API key is read from a SERVER env var (no EXPO_PUBLIC_ prefix) so it is
// never bundled into the client app. Get a free key at console.groq.com,
// then set:
//
//     GROQ_API_KEY=gsk_...
//
// in your server environment (.env.local for dev, hosting dashboard for
// prod). Until then, callAI() returns a clear "not configured" result
// instead of throwing, so the rest of the app keeps working on its non-AI
// fallbacks — same graceful-degradation contract as before.
//
// Every response is also run through isAiOutputSafe() (backend/lib/
// aiSafety.ts) before it's ever returned to a caller — a real enforcement
// layer, not just a system-prompt request, and applied here once so it
// covers every AI feature in the app automatically.
// ============================================================================

import { isAiOutputSafe } from './aiSafety';

const MODEL = 'llama-3.3-70b-versatile'; // fast, free-tier-friendly on Groq
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

export type ClaudeResult =
  | { ok: true; text: string }
  | { ok: false; error: string; notConfigured?: boolean };

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface AiCallOptions {
  system?: string;
  maxTokens?: number;
  temperature?: number;
  // Prior turns, oldest first — userContent is appended as the newest user
  // message. Omit for the existing single-shot routes; multi-turn features
  // pass the conversation so far.
  history?: ChatMessage[];
}

export async function callAI(
  userContent: string,
  opts: AiCallOptions = {},
): Promise<ClaudeResult> {
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    // Graceful, not fatal — lets you ship the app and add the key later.
    return {
      ok: false,
      notConfigured: true,
      error: 'AI features are not configured yet. Add GROQ_API_KEY on the server to enable them.',
    };
  }

  // M13's reasoning still applies unchanged: every caller here already has a
  // real non-AI fallback, so a slow upstream should never block longer than
  // this.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const messages = [
      ...(opts.system ? [{ role: 'system', content: opts.system }] : []),
      ...(opts.history ?? []),
      { role: 'user', content: userContent },
    ];

    const res = await fetch(GROQ_API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        max_tokens: opts.maxTokens ?? 1024,
        temperature: opts.temperature ?? 0.7,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const detail = await safeErr(res);
      return { ok: false, error: `Groq API error (${res.status}): ${detail}` };
    }

    const data = await res.json();
    const text: string = (data.choices?.[0]?.message?.content ?? '').trim();

    if (!text) return { ok: false, error: 'Groq returned an empty response.' };
    // Real enforcement, not just a system-prompt request — see
    // backend/lib/aiSafety.ts's header. Logged server-side (never surfaced
    // to the user as anything other than "use the template instead") so a
    // pattern of trips is actually visible to whoever's watching logs.
    if (!isAiOutputSafe(text)) {
      console.error('[ai] output failed safety check, falling back to caller template');
      return { ok: false, error: 'AI response failed a safety check.' };
    }
    return { ok: true, text };
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      return { ok: false, error: 'Groq API timed out.' };
    }
    return { ok: false, error: `Network error contacting Groq: ${e?.message ?? e}` };
  } finally {
    clearTimeout(timeout);
  }
}

async function safeErr(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return j?.error?.message ?? JSON.stringify(j);
  } catch {
    return res.statusText;
  }
}
