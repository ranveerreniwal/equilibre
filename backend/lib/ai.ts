// ============================================================================
// backend/lib/ai.ts — server-side AI client, now Google Gemini instead of
// Anthropic (Gemini has a genuinely free tier; Anthropic doesn't). Replaces
// backend/lib/claude.ts — same call shape (callAI(userContent, opts) ->
// ClaudeResult-shaped result) so the 3 call sites only needed an import/name
// change, not a rewrite.
// ----------------------------------------------------------------------------
// This module runs ONLY on the server (Expo API routes / edge functions). The
// API key is read from a SERVER env var (no EXPO_PUBLIC_ prefix) so it is
// never bundled into the client app. Get a free key at aistudio.google.com,
// then set:
//
//     GEMINI_API_KEY=AIza...
//
// in your server environment (.env.local for dev, hosting dashboard for
// prod). Until then, callAI() returns a clear "not configured" result
// instead of throwing, so the rest of the app keeps working on its non-AI
// fallbacks — same graceful-degradation contract as before.
// ============================================================================

const MODEL = 'gemini-2.0-flash'; // adjust as you like — a free-tier-friendly model
const GEMINI_API_URL = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

export type ClaudeResult =
  | { ok: true; text: string }
  | { ok: false; error: string; notConfigured?: boolean };

interface AiCallOptions {
  system?: string;
  maxTokens?: number;
  temperature?: number;
}

export async function callAI(
  userContent: string,
  opts: AiCallOptions = {},
): Promise<ClaudeResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    // Graceful, not fatal — lets you ship the app and add the key later.
    return {
      ok: false,
      notConfigured: true,
      error: 'AI features are not configured yet. Add GEMINI_API_KEY on the server to enable them.',
    };
  }

  // M13's reasoning still applies unchanged: every caller here already has a
  // real non-AI fallback, so a slow upstream should never block longer than
  // this.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(`${GEMINI_API_URL}?key=${key}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: userContent }] }],
        ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
        generationConfig: {
          maxOutputTokens: opts.maxTokens ?? 1024,
          temperature: opts.temperature ?? 0.7,
        },
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const detail = await safeErr(res);
      return { ok: false, error: `Gemini API error (${res.status}): ${detail}` };
    }

    const data = await res.json();
    // Candidates -> content.parts[] -> text, same "concatenate text parts"
    // shape as Anthropic's content blocks.
    const text: string = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p: any) => p.text ?? '')
      .join('\n')
      .trim();

    if (!text) return { ok: false, error: 'Gemini returned an empty response.' };
    return { ok: true, text };
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      return { ok: false, error: 'Gemini API timed out.' };
    }
    return { ok: false, error: `Network error contacting Gemini: ${e?.message ?? e}` };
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
