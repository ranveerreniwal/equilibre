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

// backend/routes/weekly-reflection.ts
var weekly_reflection_exports = {};
__export(weekly_reflection_exports, {
  GET: () => GET,
  OPTIONS: () => OPTIONS
});
module.exports = __toCommonJS(weekly_reflection_exports);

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

// backend/routes/weekly-reflection.ts
function reflectionHighlights(rows) {
  const out = [];
  for (const { task, payload } of rows) {
    if (!payload || payload.skipped || !Array.isArray(payload.answers)) continue;
    const answers = payload.answers.filter((a) => a?.answer && String(a.answer).trim().length > 0);
    if (answers.length) out.push({ task, answers });
  }
  return out;
}
async function handleGET(req) {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);
  const url = new URL(req.url);
  const tzOffsetMinRaw = Number(url.searchParams.get("tzOffsetMin"));
  const tzOffsetMin = Number.isFinite(tzOffsetMinRaw) ? Math.max(-720, Math.min(720, tzOffsetMinRaw)) : 0;
  const offsetMs = tzOffsetMin * 6e4;
  const localDay = (iso) => new Date(new Date(iso).getTime() - offsetMs).toISOString().slice(0, 10);
  const now = /* @__PURE__ */ new Date();
  const weekAgoDate = new Date(Date.now() - 7 * 24 * 3600 * 1e3);
  const weekAgo = weekAgoDate.toISOString();
  const [checkins, wins, journalEntries, profile, challenges, goalReflections] = await Promise.all([
    authed.db.from("checkins").select("mood, goal, created_at").gte("created_at", weekAgo).limit(500),
    authed.db.from("wins").select("text, created_at").gte("created_at", weekAgo).limit(500),
    authed.db.from("journal_entries").select("created_at").gte("created_at", weekAgo).limit(500),
    authed.db.from("profiles").select("display_name, streak, xp").eq("id", authed.userId).single(),
    authed.db.from("challenges").select("text, reflection").gte("completed_at", weekAgo).not("completed_at", "is", null).limit(200),
    authed.db.from("goal_reflections").select("goal_text, answers, source").gte("created_at", weekAgo).limit(200)
  ]);
  const checkinRows = checkins.data ?? [];
  const moods = checkinRows.map((c) => c.mood);
  const avgMood = moods.length ? (moods.reduce((a, b) => a + b, 0) / moods.length).toFixed(1) : null;
  const winRows = wins.data ?? [];
  const winTexts = winRows.map((w) => w.text).slice(0, 5);
  const name = profile.data?.display_name ?? "friend";
  const streak = profile.data?.streak ?? 0;
  const journalRows = journalEntries.data ?? [];
  const journaledDays = new Set(journalRows.map((j) => localDay(j.created_at))).size;
  const byDay = /* @__PURE__ */ new Map();
  for (const c of checkinRows) {
    const day = localDay(c.created_at);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(c.mood);
  }
  const moodsByDay = [...byDay.entries()].map(([date, vals]) => ({ date, avg_mood: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length * 10) / 10 })).sort((a, b) => a.date.localeCompare(b.date));
  const challengeRows = challenges.data ?? [];
  const goalRows = goalReflections.data ?? [];
  const taskReflections = reflectionHighlights([
    ...challengeRows.map((c) => ({ task: c.text, payload: c.reflection })),
    ...goalRows.map((g) => ({ task: g.goal_text, payload: g.answers }))
  ]).slice(0, 5);
  const summary = {
    name,
    check_ins_this_week: moods.length,
    average_mood_1to10: avgMood,
    journaled_days: journaledDays,
    current_streak: streak,
    recent_wins: winTexts,
    recent_wins_detailed: winRows.slice(0, 5).map((w) => ({ text: w.text, created_at: w.created_at })),
    task_reflections: taskReflections,
    moods_by_day: moodsByDay,
    week_start: weekAgoDate.toISOString(),
    week_end: now.toISOString()
  };
  const templateFallback = () => `Hi ${name},

This week you checked in ${summary.check_ins_this_week} time(s)` + (avgMood ? `, with an average mood around ${avgMood}/10` : "") + `, and kept a ${streak}-day streak going. ` + (winTexts.length ? `You noted wins like "${winTexts[0]}". ` : "") + `However small it felt, showing up counts. Be as kind to yourself next week as you'd be to a friend.`;
  if (!await hasAiConsent(authed)) {
    return json({ reflection: templateFallback(), source: "template", summary });
  }
  const { data: remaining } = await authed.db.rpc("weekly_reflection_generations_remaining_today");
  if (!remaining || remaining <= 0) {
    return json({ reflection: templateFallback(), source: "template", summary });
  }
  await authed.db.rpc("log_weekly_reflection_generation");
  const ai = await callAI(
    `Here is a teenager's wellness summary for the past week (JSON):

${JSON.stringify(summary, null, 2)}

Write a warm, encouraging 120-160 word reflection addressed to them by name. Acknowledge effort over outcomes, note one gentle pattern if visible, and end with a soft, optional intention for next week. If task_reflections has anything specific and genuine to reference (what they actually did or noticed), weave in one such detail naturally \u2014 otherwise skip it, don't force it. No bullet points, no clinical language.`,
    {
      system: "You are a supportive wellbeing companion writing a weekly note to a teen. Tone: warm, specific, never preachy. Celebrate small consistency.",
      maxTokens: 400,
      temperature: 0.8
    }
  );
  if (!ai.ok) {
    return json({ reflection: templateFallback(), source: "template", summary });
  }
  return json({ reflection: ai.text, source: "ai", summary });
}
var GET = withCors(handleGET);
var OPTIONS = corsPreflight;
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  GET,
  OPTIONS
});
