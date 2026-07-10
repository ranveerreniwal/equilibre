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

  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

  // Pull the week's shareable-with-self data (RLS: owner-only reads here).
  const [checkins, wins, journalCount, profile] = await Promise.all([
    authed.db.from('checkins').select('mood, goal, created_at').gte('created_at', weekAgo),
    authed.db.from('wins').select('text, created_at').gte('created_at', weekAgo),
    authed.db.from('journal_entries').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo),
    authed.db.from('profiles').select('display_name, streak, xp').eq('id', authed.userId).single(),
  ]);

  const moods = (checkins.data ?? []).map((c: { mood: number }) => c.mood);
  const avgMood = moods.length
    ? (moods.reduce((a: number, b: number) => a + b, 0) / moods.length).toFixed(1)
    : null;
  const winTexts = (wins.data ?? []).map((w: { text: string }) => w.text).slice(0, 5);
  const name = profile.data?.display_name ?? 'friend';
  const streak = profile.data?.streak ?? 0;

  // Build a compact, privacy-conscious summary object for the model.
  const summary = {
    name,
    check_ins_this_week: moods.length,
    average_mood_1to10: avgMood,
    journaled_days: journalCount.count ?? 0,
    current_streak: streak,
    recent_wins: winTexts,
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
