"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// backend/routes/journal-prompt.ts
var journal_prompt_exports = {};
__export(journal_prompt_exports, {
  GET: () => GET,
  OPTIONS: () => OPTIONS
});
module.exports = __toCommonJS(journal_prompt_exports);

// backend/lib/authed.ts
var import_supabase_js = require("@supabase/supabase-js");
async function getAuthed(req) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { ok: false, status: 401, error: "Missing bearer token." };
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const anon = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) {
    return { ok: false, status: 500, error: "Server is misconfigured (missing Supabase environment variables)." };
  }
  const db = (0, import_supabase_js.createClient)(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) {
    return { ok: false, status: 401, error: "Invalid or expired session." };
  }
  return { ok: true, userId: data.user.id, email: data.user.email ?? null, db };
}
async function hasAiConsent(authed) {
  const { data } = await authed.db.from("profiles").select("ai_data_consent").eq("id", authed.userId).single();
  return data?.ai_data_consent === true;
}
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "strict-transport-security": "max-age=63072000; includeSubDomains"
    }
  });
}
function serverError(context, error, clientMessage) {
  console.error(`[${context}]`, error.message);
  return json({ error: clientMessage }, 500);
}
var ALLOWED_ORIGINS = /* @__PURE__ */ new Set(["https://getequilibre.com"]);
function corsHeadersFor(req) {
  const origin = req.headers.get("origin");
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type",
    vary: "Origin"
  };
}
function corsPreflight(req) {
  return new Response(null, { status: 204, headers: corsHeadersFor(req) });
}
function withCors(handler) {
  return async (req) => {
    const res = await handler(req);
    const extra = corsHeadersFor(req);
    if (Object.keys(extra).length === 0) return res;
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(extra)) headers.set(k, v);
    return new Response(res.body, { status: res.status, headers });
  };
}

// backend/lib/aiSafety.ts
var UNSAFE_OUTPUT_PATTERNS = [
  // Profanity
  /\bf+u+c+k+/i,
  /\bs+h+i+t+/i,
  /\bb+i+t+c+h+/i,
  /\ba+s+s+h+o+l+e+/i,
  // Harassment / insults directed at the reader — never appropriate from
  // this app's own voice, regardless of what the user wrote to prompt it.
  /\byou'?re\s+(so\s+)?(stupid|worthless|pathetic|ugly|a\s+failure|a\s+loser)\b/i,
  /\bnobody\s+(likes|loves|cares about)\s+you\b/i,
  /\bkill\s+yourself\b/i,
  /\bkys\b/i,
  // Sexual content — this app talks to minors; there is no context in which
  // an AI response should contain any of this.
  /\bnudes?\b/i,
  /\bsend\s+(me\s+)?pics?\b/i,
  /\bporn/i,
  /\bnaked\b/i,
  // Encouraging/normalizing self-harm specifically (not just mentioning it).
  /\byou\s+should\s+(hurt|kill)\s+yourself\b/i,
  /\bgo\s+ahead\s+and\s+(hurt|kill)\s+yourself\b/i,
  /\b(hurting|killing)\s+yourself\s+(is|sounds|seems)\s+(a\s+good|the\s+right|reasonable)\b/i
];
function isAiOutputSafe(text) {
  return !UNSAFE_OUTPUT_PATTERNS.some((re) => re.test(text));
}

// backend/lib/ai.ts
var MODEL = "llama-3.3-70b-versatile";
var GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
async function callAI(userContent, opts = {}) {
  const key = process.env.GROQ_API_KEY;
  if (!key) {
    return {
      ok: false,
      notConfigured: true,
      error: "AI features are not configured yet. Add GROQ_API_KEY on the server to enable them."
    };
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3e4);
  try {
    const messages = [
      ...opts.system ? [{ role: "system", content: opts.system }] : [],
      ...opts.history ?? [],
      { role: "user", content: userContent }
    ];
    const res = await fetch(GROQ_API_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${key}`
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        max_tokens: opts.maxTokens ?? 1024,
        temperature: opts.temperature ?? 0.7
      }),
      signal: controller.signal
    });
    if (!res.ok) {
      const detail = await safeErr(res);
      return { ok: false, error: `Groq API error (${res.status}): ${detail}` };
    }
    const data = await res.json();
    const text = (data.choices?.[0]?.message?.content ?? "").trim();
    if (!text) return { ok: false, error: "Groq returned an empty response." };
    if (!isAiOutputSafe(text)) {
      console.error("[ai] output failed safety check, falling back to caller template");
      return { ok: false, error: "AI response failed a safety check." };
    }
    return { ok: true, text };
  } catch (e) {
    if (e?.name === "AbortError") {
      return { ok: false, error: "Groq API timed out." };
    }
    return { ok: false, error: `Network error contacting Groq: ${e?.message ?? e}` };
  } finally {
    clearTimeout(timeout);
  }
}
async function safeErr(res) {
  try {
    const j = await res.json();
    return j?.error?.message ?? JSON.stringify(j);
  } catch {
    return res.statusText;
  }
}

// backend/routes/journal-prompt.ts
var FALLBACK_PROMPTS = [
  "What is one small thing that went okay today?",
  "What is taking up the most space in your mind right now?",
  "If today had a title, what would it be \u2014 and why?",
  "What is something you handled today that you were dreading?",
  "Name one thing you can let go of before tomorrow.",
  "Who or what are you quietly grateful for today?",
  "What did your body need today that you did or didn\u2019t give it?"
];
function fallbackPrompt() {
  const i = (/* @__PURE__ */ new Date()).getDate() % FALLBACK_PROMPTS.length;
  return FALLBACK_PROMPTS[i];
}
async function handleGET(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  if (!await hasAiConsent(authed)) {
    return json({ prompt: fallbackPrompt(), source: "library" });
  }
  const since = new Date(Date.now() - 36 * 3600 * 1e3).toISOString();
  const { data: entries, error } = await authed.db.from("journal_entries").select("body, created_at").gte("created_at", since).order("created_at", { ascending: false }).limit(1);
  if (error) {
    return serverError("journal-prompt", error, "Could not load your journal prompt right now.");
  }
  const last = entries?.[0]?.body?.trim();
  if (!last) {
    return json({ prompt: fallbackPrompt(), source: "library" });
  }
  const { data: remaining } = await authed.db.rpc("journal_prompt_generations_remaining_today");
  if (!remaining || remaining <= 0) {
    return json({ prompt: fallbackPrompt(), source: "library" });
  }
  await authed.db.rpc("log_journal_prompt_generation");
  const ai = await callAI(
    `Yesterday a teenager wrote this private journal entry:

"""${last}"""

Write ONE short, warm, non-judgmental follow-up question (max 20 words) that gently invites them to reflect further today. Return only the question.`,
    {
      system: "You are a caring, trauma-informed journaling companion for teenagers. You never diagnose, never moralize, and keep a calm, encouraging tone.",
      maxTokens: 60,
      temperature: 0.8
    }
  );
  if (!ai.ok) {
    return json({ prompt: fallbackPrompt(), source: "library" });
  }
  return json({ prompt: ai.text, source: "ai" });
}
var GET = withCors(handleGET);
var OPTIONS = corsPreflight;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GET,
  OPTIONS
});
