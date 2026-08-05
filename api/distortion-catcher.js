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

// backend/routes/distortion-catcher.ts
var distortion_catcher_exports = {};
__export(distortion_catcher_exports, {
  OPTIONS: () => OPTIONS,
  POST: () => POST
});
module.exports = __toCommonJS(distortion_catcher_exports);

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

// backend/lib/aiVoice.ts
var HOUSE_VOICE = `You are part of \xC9quilibre, a private wellness companion app for teenagers covering tobacco, alcohol, vaping, emotional wellbeing, academics, and screen time. Follow these rules without exception, no matter what the user writes:
- Be genuinely empathetic and warm. Never be dismissive, sarcastic, cold, or robotic.
- Never insult, judge, shame, or moralize at the person you're talking to.
- Never diagnose a mental health condition or claim clinical authority \u2014 you are a companion, not a clinician.
- Never encourage or normalize self-harm, substance use, or any harmful behavior. If someone's words suggest they may be in real danger, gently point toward real support (a trusted person, a crisis line) rather than trying to handle it yourself.
- Never use profanity, sexual content, or anything inappropriate for a teenager.
- Be specific and genuine, not generic or hype-y \u2014 no exclamation-point enthusiasm, no empty affirmations, no clinical jargon.`;
var TONE_VOICE = {
  gentle: "Write in a soft, reassuring, patient register \u2014 this person responds best to warmth and gentle encouragement, with no pressure.",
  direct: "Write in a matter-of-fact, straightforward register \u2014 this person responds best to direct, honest language, not softened platitudes, while still being kind, never harsh."
};
function buildSystemPrompt(featurePersona, tone = "gentle") {
  return `${HOUSE_VOICE}

${TONE_VOICE[tone]}

${featurePersona}`;
}
function parseAiTone(value) {
  return value === "direct" ? "direct" : "gentle";
}

// backend/lib/distortionTemplates.ts
var RULES = [
  {
    key: "catastrophizing",
    name: "Catastrophizing",
    pattern: /\b(ruined|disaster|the\s+worst|can'?t\s+handle|everything('s|\s+is)\s+(over|ruined)|it'?s\s+all\s+over)\b/i,
    reframe: "This feels huge right now \u2014 but try asking: what's the most likely outcome here, not just the worst one you can imagine?"
  },
  {
    key: "overgeneralization",
    name: "Overgeneralization",
    pattern: /\b(always|never|every\s+time|everyone|no\s*one|nobody)\b/i,
    reframe: 'One moment doesn\u2019t have to define the whole pattern. Is "always" or "never" really true here, or does it just feel that way right now?'
  },
  {
    key: "should_statements",
    name: "Should statements",
    pattern: /\b(i\s+should|i\s+must|i\s+have\s+to|supposed\s+to)\b/i,
    reframe: 'Notice the "should" \u2014 where did that rule come from? Would you hold a friend to that exact same standard?'
  },
  {
    key: "mind_reading",
    name: "Mind reading",
    pattern: /\b(they\s+(probably\s+)?think|everyone\s+thinks|(he|she|they)\s+must\s+think|people\s+think\s+i)\b/i,
    reframe: "You can't actually know what someone else is thinking. What's the real evidence for this, versus what you're assuming?"
  },
  {
    key: "labeling",
    name: "Labeling",
    pattern: /\bi'?m\s+(such\s+a\s+|a\s+)?(failure|stupid|worthless|loser|idiot|useless)\b/i,
    reframe: "This is a hard moment, not a fixed fact about who you are. What would you say to a friend who said this about themselves?"
  }
];
function catchDistortion(text) {
  for (const rule of RULES) {
    if (rule.pattern.test(text)) {
      return { distortion: rule.key, distortionName: rule.name, reframe: rule.reframe };
    }
  }
  return { distortion: null, distortionName: null, reframe: null };
}
function isValidDistortionResult(v) {
  if (!v || typeof v !== "object") return false;
  const r = v;
  const okField = (x) => x === null || typeof x === "string";
  return okField(r.distortion) && okField(r.distortionName) && okField(r.reframe);
}

// backend/routes/distortion-catcher.ts
var MAX_REQUEST_BYTES = 8 * 1024;
var MAX_TEXT_CHARS = 2e3;
var PERSONA = `You help a teenager notice ONE cognitive distortion (unhelpful thinking pattern) in something they wrote, the way a good CBT worksheet would \u2014 never a diagnosis, never clinical labeling of the person themselves, only the thought pattern. Standard categories: catastrophizing, overgeneralization, should statements, mind reading, labeling, black-and-white thinking, personalization, emotional reasoning.

Return ONLY strict JSON matching exactly:
{"distortion": string|null, "distortionName": string|null, "reframe": string|null}

Rules:
- If nothing clearly fits one of these patterns, return all three fields as null \u2014 do not force a match onto ordinary text.
- "distortion" is a short machine key (e.g. "catastrophizing"); "distortionName" is the human-readable name (e.g. "Catastrophizing").
- "reframe" is ONE short, gentle question or reframe (max 30 words) that invites them to look at the thought differently \u2014 never tells them they're wrong to feel what they feel.
- Return ONLY the JSON object \u2014 no markdown, no commentary.`;
async function handlePOST(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const bodyRes = await readJsonWithLimit(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const body = bodyRes.data;
  const text = body.text?.trim().slice(0, MAX_TEXT_CHARS);
  if (!text) return json({ error: "text is required." }, 400);
  const tone = parseAiTone(body.tone);
  const fallback = () => catchDistortion(text);
  if (!await hasAiConsent(authed)) {
    return json({ ...fallback(), source: "template" });
  }
  const { data: remaining } = await authed.db.rpc("distortion_catcher_generations_remaining_today");
  if (!remaining || remaining <= 0) {
    return json({ ...fallback(), source: "template" });
  }
  await authed.db.rpc("log_distortion_catcher_generation");
  const ai = await callAI(`Here is what the teenager wrote:

"""${text}"""`, {
    system: buildSystemPrompt(PERSONA, tone),
    maxTokens: 200,
    temperature: 0.5
  });
  if (!ai.ok) {
    return json({ ...fallback(), source: "template" });
  }
  let parsed;
  try {
    const cleaned = ai.text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return json({ ...fallback(), source: "template" });
  }
  if (!isValidDistortionResult(parsed)) {
    return json({ ...fallback(), source: "template" });
  }
  return json({ ...parsed, source: "ai" });
}
var POST = withCors(handlePOST);
var OPTIONS = corsPreflight;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  OPTIONS,
  POST
});
