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

// backend/routes/verification-questions.ts
var verification_questions_exports = {};
__export(verification_questions_exports, {
  OPTIONS: () => OPTIONS,
  POST: () => POST
});
module.exports = __toCommonJS(verification_questions_exports);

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
async function readJsonWithLimit(req, maxBytes) {
  if (!req.body) {
    try {
      return { ok: true, data: await req.json() };
    } catch {
      return { ok: false, status: 400, error: "Invalid JSON body." };
    }
  }
  const reader = req.body.getReader();
  const chunks = [];
  let received = 0;
  for (; ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {
      });
      return { ok: false, status: 413, error: "Request too large." };
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, data: JSON.parse(new TextDecoder().decode(combined)) };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON body." };
  }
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

// backend/lib/verificationTemplates.ts
var EMOJI_GENERIC = ["\u{1F60A}", "\u{1F60C}", "\u{1F610}", "\u{1F615}"];
var TEMPLATES = [
  {
    test: /dish|\bsink\b/i,
    build: () => [
      { question: "What was the worst thing in the sink?", type: "chips", options: ["Pan", "Mug graveyard", "Mystery bowl", "Other"] },
      { question: "How's the kitchen feel now?", type: "emoji", options: ["\u{1F60A}", "\u{1F60C}", "\u{1F610}", "\u{1F605}"] }
    ]
  },
  {
    test: /outdoor|outside|touch grass|\bpark\b|fresh air/i,
    build: () => [
      { question: "Where'd you go?", type: "chips", options: ["Walk", "Park", "Balcony", "Other"] },
      { question: "How was it?", type: "emoji", options: ["\u{1F60A}", "\u{1F60C}", "\u{1F610}", "\u{1F975}"] }
    ]
  },
  {
    test: /\bstudy\b|studied|revis|homework|read a chapter|practice question|assignment/i,
    build: ({ subjects }) => [
      {
        question: "What did you cover?",
        type: "chips",
        options: [...subjects?.length ? subjects.slice(0, 4) : ["Math", "Reading"], "Other"]
      },
      { question: "How focused did you feel?", type: "emoji", options: ["\u{1F624}", "\u{1F642}", "\u{1F610}", "\u{1F971}"] }
    ]
  },
  {
    test: /screen break|put.*phone|phone down|log off|unplug/i,
    build: () => [
      { question: "What did you do instead?", type: "chips", options: ["Stretched", "Talked to someone", "Drank water", "Other"] },
      { question: "How do you feel?", type: "emoji", options: ["\u{1F60A}", "\u{1F60C}", "\u{1F610}", "\u{1F629}"] }
    ]
  },
  {
    test: /exercise|workout|\byoga\b|\brun\b|\bjog|\bgym\b/i,
    build: () => [
      { question: "What kind of movement?", type: "chips", options: ["Stretching", "Cardio", "Strength", "Other"] },
      { question: "How does your body feel?", type: "emoji", options: ["\u{1F4AA}", "\u{1F60C}", "\u{1F610}", "\u{1F62E}\u200D\u{1F4A8}"] }
    ]
  },
  {
    test: /\bsleep\b|bed early|wind down/i,
    build: () => [
      { question: "How rested do you feel right now?", type: "emoji", options: ["\u{1F634}", "\u{1F60C}", "\u{1F610}", "\u{1F635}\u200D\u{1F4AB}"] }
    ]
  },
  {
    test: /breath|meditat|mindful/i,
    build: () => [
      { question: "How do you feel now?", type: "emoji", options: ["\u{1F60C}", "\u{1F642}", "\u{1F610}", "\u{1F624}"] }
    ]
  },
  {
    test: /drink water|hydrat/i,
    build: () => [
      { question: "How do you feel?", type: "emoji", options: ["\u{1F60A}", "\u{1F60C}", "\u{1F610}", "\u{1F634}"] }
    ]
  },
  {
    test: /\b(clean|tidy|declutter|organi[sz]e)\b/i,
    build: () => [
      { question: "What did you tidy?", type: "chips", options: ["Clothes", "Desk", "Floor", "Other"] },
      { question: "How's it feel now?", type: "emoji", options: ["\u{1F60A}", "\u{1F60C}", "\u{1F610}", "\u{1F605}"] }
    ]
  }
];
function genericFallback() {
  return [
    { question: "How'd it go?", type: "emoji", options: EMOJI_GENERIC },
    { question: "Anything you want to note? (optional)", type: "text" }
  ];
}
function templateQuestionsFor(taskText, opts = {}) {
  const text = taskText ?? "";
  for (const t of TEMPLATES) {
    if (t.test.test(text)) return t.build(opts);
  }
  return genericFallback();
}
function isValidQuestionSet(value) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2) return false;
  let textCount = 0;
  let requiredCount = 0;
  for (const q of value) {
    if (typeof q !== "object" || q === null) return false;
    const { question, type, options } = q;
    if (typeof question !== "string" || question.trim().length < 1 || question.length > 80) return false;
    if (type !== "chips" && type !== "emoji" && type !== "text") return false;
    if (type === "text") {
      if (options !== void 0) return false;
      textCount++;
    } else {
      if (!Array.isArray(options) || options.length < 2 || options.length > 5) return false;
      if (!options.every((o) => typeof o === "string" && o.trim().length >= 1 && o.length <= 24)) return false;
      requiredCount++;
    }
  }
  return textCount <= 1 && requiredCount >= 1;
}

// backend/routes/verification-questions.ts
var MAX_REQUEST_BYTES = 16 * 1024;
async function handlePOST(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const bodyRes = await readJsonWithLimit(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const body = bodyRes.data;
  const taskText = body.taskText?.trim().slice(0, 500);
  if (!taskText) return json({ error: "taskText is required." }, 400);
  const subjects = Array.isArray(body.subjects) ? body.subjects.filter((s) => typeof s === "string").slice(0, 20) : void 0;
  const fallback = () => templateQuestionsFor(taskText, { subjects });
  if (!await hasAiConsent(authed)) {
    return json({ questions: fallback(), source: "template" });
  }
  const { data: remaining } = await authed.db.rpc("verification_question_generations_remaining_today");
  if (!remaining || remaining <= 0) {
    return json({ questions: fallback(), source: "template" });
  }
  await authed.db.rpc("log_verification_question_generation");
  const ai = await callAI(
    `Task: "${taskText}"${subjects?.length ? `
The user's subjects: ${subjects.join(", ")}` : ""}

Return ONLY strict JSON matching exactly:
{"questions":[{"question":string,"type":"chips"|"emoji"|"text","options"?:string[]}]}

Rules:
- 1 or 2 questions total.
- At most one question may be type "text" (short optional free-text), and only if chips/emoji genuinely don't fit \u2014 never as the only question.
- At least one question must be "chips" or "emoji" with 2-5 short options (each under 20 characters).
- Prefer "emoji" for a feeling/how-it-went question.
- Questions must be specific to the task text above, not generic ("did you do it?" is never acceptable).
- Never imply the user might be lying. Reflective tone only ("what/how"), never accusatory ("did you really").
Return ONLY the JSON object \u2014 no markdown, no commentary.`,
    {
      system: "You write short, specific verification questions for a teen habit-tracking app. When someone marks a personal task done, you generate quick reflection questions that would be easy to answer honestly if they actually did it, and awkward to fake convincingly \u2014 never accusatory, never implying doubt. You return strict JSON only.",
      maxTokens: 300,
      temperature: 0.6
    }
  );
  if (!ai.ok) {
    return json({ questions: fallback(), source: "template" });
  }
  let parsed;
  try {
    const cleaned = ai.text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return json({ questions: fallback(), source: "template" });
  }
  const questions = parsed?.questions;
  if (!isValidQuestionSet(questions)) {
    return json({ questions: fallback(), source: "template" });
  }
  return json({ questions, source: "ai" });
}
var POST = withCors(handlePOST);
var OPTIONS = corsPreflight;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  OPTIONS,
  POST
});
