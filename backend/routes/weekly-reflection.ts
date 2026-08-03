// ============================================================================
// app/api/weekly-reflection+api.ts — the weekly AI reflection.
// ----------------------------------------------------------------------------
// GET to receive a warm, personal narrative summarizing the user's week,
// assembled from their check-ins, wins, and journaling frequency. The client
// renders the returned text into a downloadable PDF (see lib/pdf.ts on the
// client side). We send Claude AGGREGATES and counts, plus at most short
// snippets — never dumps of the full private journal.
// ============================================================================

import { getAuthed, hasAiConsent, json, withCors, corsPreflight } from '../lib/authed';
import { callAI } from '../lib/ai';
import { ReflectionPayload } from '../lib/verificationTemplates';

// Pulls a few real, non-skipped verification answers out of either
// Challenges' reflection jsonb or goal_reflections.answers — same shape
// either way (ReflectionPayload). Skipped ones and blank answers are
// excluded; there's nothing to reflect back for those.
function reflectionHighlights(
  rows: { task: string; payload: ReflectionPayload | null }[],
): { task: string; answers: { question: string; answer: string }[] }[] {
  const out: { task: string; answers: { question: string; answer: string }[] }[] = [];
  for (const { task, payload } of rows) {
    if (!payload || payload.skipped || !Array.isArray(payload.answers)) continue;
    const answers = payload.answers.filter((a) => a?.answer && String(a.answer).trim().length > 0);
    if (answers.length) out.push({ task, answers });
  }
  return out;
}

async function handleGET(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  // The client's UTC offset in minutes (JS Date#getTimezoneOffset convention:
  // UTC = local + offset), so "day" boundaries below match the user's own
  // calendar day instead of the server's UTC day.
  const url = new URL(req.url);
  const tzOffsetMinRaw = Number(url.searchParams.get('tzOffsetMin'));
  // M12: real UTC offsets never exceed +/-14h (720min covers every real
  // zone with margin) — clamp rather than trust an arbitrary client value.
  const tzOffsetMin = Number.isFinite(tzOffsetMinRaw) ? Math.max(-720, Math.min(720, tzOffsetMinRaw)) : 0;
  const offsetMs = tzOffsetMin * 60000;
  const localDay = (iso: string) => new Date(new Date(iso).getTime() - offsetMs).toISOString().slice(0, 10);

  const now = new Date();
  const weekAgoDate = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const weekAgo = weekAgoDate.toISOString();

  // Pull the week's shareable-with-self data (RLS: owner-only reads here).
  // Explicit .limit() on every query as defense-in-depth: nothing rate-
  // limits creating checkins/wins/journal_entries directly today, so a
  // flooded table could otherwise make this single request pull thousands
  // of rows. A real week never approaches these caps.
  const [checkins, wins, journalEntries, profile, challenges, goalReflections] = await Promise.all([
    authed.db.from('checkins').select('mood, goal, created_at').gte('created_at', weekAgo).limit(500),
    authed.db.from('wins').select('text, created_at').gte('created_at', weekAgo).limit(500),
    authed.db.from('journal_entries').select('created_at').gte('created_at', weekAgo).limit(500),
    authed.db.from('profiles').select('display_name, streak, xp').eq('id', authed.userId).single(),
    authed.db.from('challenges').select('text, reflection').gte('completed_at', weekAgo).not('completed_at', 'is', null).limit(200),
    authed.db.from('goal_reflections').select('goal_text, answers, source').gte('created_at', weekAgo).limit(200),
  ]);

  const checkinRows = (checkins.data ?? []) as { mood: number; created_at: string }[];
  const moods = checkinRows.map((c) => c.mood);
  const avgMood = moods.length
    ? (moods.reduce((a: number, b: number) => a + b, 0) / moods.length).toFixed(1)
    : null;
  const winRows = (wins.data ?? []) as { text: string; created_at: string }[];
  const winTexts = winRows.map((w) => w.text).slice(0, 5);
  const name = profile.data?.display_name ?? 'friend';
  const streak = profile.data?.streak ?? 0;

  // Distinct calendar days journaled, not raw entry count — multiple entries
  // on the same day shouldn't inflate this past the number of days it covers.
  const journalRows = (journalEntries.data ?? []) as { created_at: string }[];
  const journaledDays = new Set(journalRows.map((j) => localDay(j.created_at))).size;

  // Real per-day mood averages this week, for the PDF's "peaked on X" read —
  // grouped from the same checkins rows already fetched above, by the user's
  // own local day rather than the server's UTC day.
  const byDay = new Map<string, number[]>();
  for (const c of checkinRows) {
    const day = localDay(c.created_at);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day)!.push(c.mood);
  }
  const moodsByDay = [...byDay.entries()]
    .map(([date, vals]) => ({ date, avg_mood: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10 }))
    .sort((a, b) => a.date.localeCompare(b.date));

  // A few real, non-skipped task-verification answers (Challenges' own
  // reflection jsonb, or Study goals' goal_reflections — same
  // ReflectionPayload shape either way), so the reflection can reference
  // something specific ("you mentioned focusing on chemistry") instead of
  // only aggregate counts. Capped at 5, same as recent_wins.
  const challengeRows = (challenges.data ?? []) as { text: string; reflection: ReflectionPayload | null }[];
  const goalRows = (goalReflections.data ?? []) as { goal_text: string; answers: ReflectionPayload | null }[];
  const taskReflections = reflectionHighlights([
    ...challengeRows.map((c) => ({ task: c.text, payload: c.reflection })),
    ...goalRows.map((g) => ({ task: g.goal_text, payload: g.answers })),
  ]).slice(0, 5);

  // Build a compact, privacy-conscious summary object for the model.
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
    week_end: now.toISOString(),
  };

  const templateFallback = () =>
    `Hi ${name},\n\n` +
    `This week you checked in ${summary.check_ins_this_week} time(s)` +
    (avgMood ? `, with an average mood around ${avgMood}/10` : '') +
    `, and kept a ${streak}-day streak going. ` +
    (winTexts.length ? `You noted wins like "${winTexts[0]}". ` : '') +
    `However small it felt, showing up counts. Be as kind to yourself next week as you'd be to a friend.`;

  // H2/0055: `summary` above is computed either way (it's returned to the
  // user's own client regardless of AI use — that's not third-party
  // sharing). What consent actually gates is whether it gets sent to
  // Anthropic at all — checked against the server's own record now, not a
  // client-supplied query param.
  if (!(await hasAiConsent(authed))) {
    return json({ reflection: templateFallback(), source: 'template', summary });
  }

  // Daily cap on the Claude call itself (migration 0036) — same pattern as
  // verification-questions (0031). The template fallback is free to
  // compute, so running out of quota just means a templated note instead of
  // an AI-generated one, not an error.
  const { data: remaining } = await authed.db.rpc('weekly_reflection_generations_remaining_today');
  if (!remaining || remaining <= 0) {
    return json({ reflection: templateFallback(), source: 'template', summary });
  }
  await authed.db.rpc('log_weekly_reflection_generation');

  const ai = await callAI(
    `Here is a teenager's wellness summary for the past week (JSON):\n\n` +
      `${JSON.stringify(summary, null, 2)}\n\n` +
      `Write a warm, encouraging 120-160 word reflection addressed to them by name. ` +
      `Acknowledge effort over outcomes, note one gentle pattern if visible, and end ` +
      `with a soft, optional intention for next week. If task_reflections has anything ` +
      `specific and genuine to reference (what they actually did or noticed), weave in ` +
      `one such detail naturally — otherwise skip it, don't force it. No bullet points, ` +
      `no clinical language.`,
    {
      system:
        'You are a supportive wellbeing companion writing a weekly note to a teen. ' +
        'Tone: warm, specific, never preachy. Celebrate small consistency.',
      maxTokens: 400,
      temperature: 0.8,
    },
  );

  if (!ai.ok) {
    // Graceful fallback: a template note so the PDF still generates.
    return json({ reflection: templateFallback(), source: 'template', summary });
  }

  return json({ reflection: ai.text, source: 'ai', summary });
}

// M-03 (security audit): see backend/lib/authed.ts's withCors/corsPreflight.
export const GET = withCors(handleGET);
export const OPTIONS = corsPreflight;
