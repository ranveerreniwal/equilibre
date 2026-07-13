// ============================================================================
// app/api/weekly-reflection+api.ts — the weekly AI reflection.
// ----------------------------------------------------------------------------
// GET to receive a warm, personal narrative summarizing the user's week,
// assembled from their check-ins, wins, and journaling frequency. The client
// renders the returned text into a downloadable PDF (see lib/pdf.ts on the
// client side). We send Claude AGGREGATES and counts, plus at most short
// snippets — never dumps of the full private journal.
// ============================================================================

import { getAuthed, json } from '../../backend/lib/authed';
import { callAnthropic } from '../../backend/lib/claude';

export async function GET(req: Request): Promise<Response> {
  const authed = await getAuthed(req);
  if (!authed.ok) return json({ error: authed.error }, authed.status);

  // The client's UTC offset in minutes (JS Date#getTimezoneOffset convention:
  // UTC = local + offset), so "day" boundaries below match the user's own
  // calendar day instead of the server's UTC day.
  const url = new URL(req.url);
  const tzOffsetMin = Number(url.searchParams.get('tzOffsetMin'));
  const offsetMs = Number.isFinite(tzOffsetMin) ? tzOffsetMin * 60000 : 0;
  const localDay = (iso: string) => new Date(new Date(iso).getTime() - offsetMs).toISOString().slice(0, 10);

  const now = new Date();
  const weekAgoDate = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const weekAgo = weekAgoDate.toISOString();

  // Pull the week's shareable-with-self data (RLS: owner-only reads here).
  const [checkins, wins, journalEntries, profile] = await Promise.all([
    authed.db.from('checkins').select('mood, goal, created_at').gte('created_at', weekAgo),
    authed.db.from('wins').select('text, created_at').gte('created_at', weekAgo),
    authed.db.from('journal_entries').select('created_at').gte('created_at', weekAgo),
    authed.db.from('profiles').select('display_name, streak, xp').eq('id', authed.userId).single(),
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

  // Build a compact, privacy-conscious summary object for the model.
  const summary = {
    name,
    check_ins_this_week: moods.length,
    average_mood_1to10: avgMood,
    journaled_days: journaledDays,
    current_streak: streak,
    recent_wins: winTexts,
    recent_wins_detailed: winRows.slice(0, 5).map((w) => ({ text: w.text, created_at: w.created_at })),
    moods_by_day: moodsByDay,
    week_start: weekAgoDate.toISOString(),
    week_end: now.toISOString(),
  };

  const ai = await callAnthropic(
    `Here is a teenager's wellness summary for the past week (JSON):\n\n` +
      `${JSON.stringify(summary, null, 2)}\n\n` +
      `Write a warm, encouraging 120-160 word reflection addressed to them by name. ` +
      `Acknowledge effort over outcomes, note one gentle pattern if visible, and end ` +
      `with a soft, optional intention for next week. No bullet points, no clinical language.`,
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
    const fallback =
      `Hi ${name},\n\n` +
      `This week you checked in ${summary.check_ins_this_week} time(s)` +
      (avgMood ? `, with an average mood around ${avgMood}/10` : '') +
      `, and kept a ${streak}-day streak going. ` +
      (winTexts.length ? `You noted wins like "${winTexts[0]}". ` : '') +
      `However small it felt, showing up counts. Be as kind to yourself next week as you'd be to a friend.`;
    return json({ reflection: fallback, source: 'template', summary });
  }

  return json({ reflection: ai.text, source: 'ai', summary });
}
