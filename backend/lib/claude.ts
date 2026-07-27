// ============================================================================
// backend/lib/claude.ts — server-side Claude client.
// ----------------------------------------------------------------------------
// This module runs ONLY on the server (Expo API routes / edge functions). The
// API key is read from a SERVER env var (no EXPO_PUBLIC_ prefix) so it is never
// bundled into the client app. When you get your Anthropic key, set:
//
//     ANTHROPIC_API_KEY=sk-ant-...
//
// in your server environment (.env.local for dev, hosting dashboard for prod).
// Until then, callAnthropic() returns a clear "not configured" result instead
// of throwing, so the rest of the app keeps working.
// ============================================================================

const ANTHROPIC_API_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-4-6';           // adjust as you like
const API_VERSION = '2023-06-01';

export type ClaudeResult =
  | { ok: true; text: string }
  | { ok: false; error: string; notConfigured?: boolean };

interface ClaudeCallOptions {
  system?: string;
  maxTokens?: number;
  temperature?: number;
}

export async function callAnthropic(
  userContent: string,
  opts: ClaudeCallOptions = {},
): Promise<ClaudeResult> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    // Graceful, not fatal — lets you ship the app and add the key later.
    return {
      ok: false,
      notConfigured: true,
      error: 'AI features are not configured yet. Add ANTHROPIC_API_KEY on the server to enable them.',
    };
  }

  // M13: no timeout meant a hung Anthropic call hung this whole request
  // indefinitely — every caller here already has a real non-AI fallback, so
  // there's no reason a slow upstream should ever block longer than this.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch(ANTHROPIC_API_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': API_VERSION,
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: opts.maxTokens ?? 1024,
        temperature: opts.temperature ?? 0.7,
        system: opts.system,
        messages: [{ role: 'user', content: userContent }],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const detail = await safeErr(res);
      return { ok: false, error: `Claude API error (${res.status}): ${detail}` };
    }

    const data = await res.json();
    // Content is an array of blocks; concatenate the text blocks.
    const text: string = (data.content ?? [])
      .filter((b: any) => b.type === 'text')
      .map((b: any) => b.text)
      .join('\n')
      .trim();

    if (!text) return { ok: false, error: 'Claude returned an empty response.' };
    return { ok: true, text };
  } catch (e: any) {
    if (e?.name === 'AbortError') {
      return { ok: false, error: 'Claude API timed out.' };
    }
    return { ok: false, error: `Network error contacting Claude: ${e?.message ?? e}` };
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
