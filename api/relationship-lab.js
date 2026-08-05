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

// backend/routes/relationship-lab.ts
var relationship_lab_exports = {};
__export(relationship_lab_exports, {
  OPTIONS: () => OPTIONS,
  POST: () => POST
});
module.exports = __toCommonJS(relationship_lab_exports);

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

// backend/routes/relationship-lab.ts
var MAX_REQUEST_BYTES = 16 * 1024;
var MAX_MESSAGES = 20;
var MAX_MESSAGE_CHARS = 2e3;
var MAX_SCENARIO_CHARS = 1e3;
var FALLBACK_ROLEPLAY = [
  "I'm listening. Go ahead and say what you were planning to say.",
  "Okay \u2014 I hear you. What made you want to bring this up?",
  "I'm not sure I follow. Can you say more about what you mean?"
];
var FALLBACK_FEEDBACK = "You said what you meant clearly, which is the hardest part. One thing to try next time: pause after the other person responds instead of rushing to your next point \u2014 it gives the real conversation room to actually go somewhere.";
function fallbackReply(mode) {
  if (mode === "feedback") return FALLBACK_FEEDBACK;
  return FALLBACK_ROLEPLAY[Math.floor(Math.random() * FALLBACK_ROLEPLAY.length)];
}
var ROLEPLAY_PERSONA = (scenario) => `You help a teenager practice a real, difficult conversation before having it for real, by roleplaying AS THE OTHER PERSON in a scenario they describe.

The scenario they want to practice: """${scenario}"""

Rules:
- Stay in character as the other person in that scenario. Respond the way a realistic, three-dimensional person might \u2014 not a pushover who instantly agrees with everything, not a cartoon villain who's needlessly cruel \u2014 so the practice is actually useful for a real conversation.
- Keep every reply SHORT \u2014 1-3 sentences, like real spoken dialogue, never a monologue.
- If the scenario isn't actually a practice-worthy conversation (romantic/sexual roleplay, anything about manipulating or harming someone, or anything that isn't really a conversation-practice request), don't play along \u2014 gently explain this tool is for practicing real conversations and ask them to describe an actual situation instead.
- Never break character to give advice inside the roleplay itself \u2014 feedback happens separately, only when asked for outside the scene.`;
var FEEDBACK_PERSONA = (scenario) => `You just finished roleplaying as "the other person" in a conversation a teenager was practicing for real life. The scenario was: """${scenario}"""

Now step OUT of character entirely. Give brief, kind, specific feedback on how they handled the practice conversation \u2014 3-4 sentences total: one genuine thing they did well, and one specific thing they could try differently next time. Never harsh, never generic ("good job!"), always specific to what they actually said.`;
async function handlePOST(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const bodyRes = await readJsonWithLimit(req, MAX_REQUEST_BYTES);
  if (!bodyRes.ok) return json({ error: bodyRes.error }, bodyRes.status);
  const body = bodyRes.data;
  const scenario = body.scenario?.trim().slice(0, MAX_SCENARIO_CHARS);
  if (!scenario) return json({ error: "scenario is required." }, 400);
  const mode = body.mode === "feedback" ? "feedback" : "roleplay";
  const tone = parseAiTone(body.tone);
  const messages = Array.isArray(body.messages) ? body.messages.slice(-MAX_MESSAGES) : [];
  const cleaned = messages.filter((m) => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string").map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE_CHARS) }));
  if (!await hasAiConsent(authed)) {
    return json({ reply: fallbackReply(mode), source: "template" });
  }
  const { data: remaining } = await authed.db.rpc("relationship_lab_generations_remaining_today");
  if (!remaining || remaining <= 0) {
    return json({ reply: fallbackReply(mode), source: "template" });
  }
  await authed.db.rpc("log_relationship_lab_generation");
  const persona = mode === "feedback" ? FEEDBACK_PERSONA(scenario) : ROLEPLAY_PERSONA(scenario);
  const promptContent = mode === "feedback" ? "Give your feedback now, based on the conversation above." : cleaned[cleaned.length - 1]?.content ?? "Start the scene in character, briefly.";
  const history = mode === "feedback" ? cleaned : cleaned.slice(0, -1);
  const ai = await callAI(promptContent, {
    system: buildSystemPrompt(persona, tone),
    history,
    maxTokens: 200,
    temperature: 0.85
  });
  if (!ai.ok) {
    return json({ reply: fallbackReply(mode), source: "template" });
  }
  return json({ reply: ai.text, source: "ai" });
}
var POST = withCors(handlePOST);
var OPTIONS = corsPreflight;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  OPTIONS,
  POST
});
