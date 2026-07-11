// ============================================================================
// lib/pdf.ts — turn the weekly reflection into a shareable PDF.
// ----------------------------------------------------------------------------
// Fetches the weekly reflection (Claude-generated when configured, template
// otherwise) from the API, renders it into simple styled HTML, and uses
// expo-print to produce a PDF the user can save or share via expo-sharing.
// Which sections appear (reflection/stats/wins) is user-controlled via
// PdfPrefsState (lib/trackers.ts), edited on the Report screen.
// ============================================================================

import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { apiGet } from './api';
import { getJSON } from './localStore';
import { PDF_PREFS_KEY, DEFAULT_PDF_PREFS, PdfPrefsState } from './trackers';

interface WeeklyResponse {
  reflection: string;
  source: 'ai' | 'template';
  summary: {
    name: string;
    check_ins_this_week: number;
    average_mood_1to10: string | null;
    journaled_days: number;
    current_streak: number;
    recent_wins: string[];
  };
}

function buildHtml(r: WeeklyResponse, prefs: PdfPrefsState): string {
  const s = r.summary;
  const wins = s.recent_wins.length
    ? `<ul>${s.recent_wins.map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>`
    : '<p style="color:#9C5C77">No wins logged yet — that\'s okay.</p>';

  const reflectionSection = prefs.includeReflection
    ? `<div class="reflection">${escapeHtml(r.reflection).replace(/\n/g, '<br/>')}</div>`
    : '';
  const statsSection = prefs.includeStats
    ? `<div class="stats">
        <div class="stat"><b>${s.check_ins_this_week}</b><span>Check-ins</span></div>
        <div class="stat"><b>${s.average_mood_1to10 ?? '—'}</b><span>Avg mood</span></div>
        <div class="stat"><b>${s.journaled_days}</b><span>Journal days</span></div>
        <div class="stat"><b>${s.current_streak}</b><span>Streak</span></div>
      </div>`
    : '';
  const winsSection = prefs.includeWins ? `<h3>Recent wins</h3>${wins}` : '';

  return `
  <html>
    <head><meta charset="utf-8" />
      <style>
        body { font-family: -apple-system, Helvetica, sans-serif; color: #1A0E14; padding: 40px; }
        h1 { color: #E0407A; font-size: 26px; margin-bottom: 4px; }
        .date { color: #9C5C77; font-size: 13px; margin-bottom: 24px; }
        .reflection { font-size: 15px; line-height: 1.7; background: #FFF6FA; border-radius: 12px; padding: 20px; margin-bottom: 24px; }
        .stats { display: flex; flex-wrap: wrap; gap: 12px; }
        .stat { background: #FFEAF2; border-radius: 10px; padding: 12px 16px; }
        .stat b { display: block; font-size: 20px; color: #E0407A; }
        .stat span { font-size: 11px; color: #9C5C77; text-transform: uppercase; }
        h3 { margin-top: 24px; color: #1A0E14; }
        li { margin: 4px 0; }
      </style>
    </head>
    <body>
      <h1>Your Week — Équilibre</h1>
      <div class="date">${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}</div>
      ${reflectionSection}
      ${statsSection}
      ${winsSection}
      <p style="margin-top:32px;color:#9C5C77;font-size:11px">Generated privately on your device. Your journal entries are never included.</p>
    </body>
  </html>`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export async function exportWeeklyPdf(): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const [data, prefs] = await Promise.all([
      apiGet<WeeklyResponse>('/api/weekly-reflection'),
      getJSON(PDF_PREFS_KEY, DEFAULT_PDF_PREFS),
    ]);
    if (!data?.reflection) return { ok: false, error: 'Could not build your reflection.' };
    const html = buildHtml(data, prefs);
    const { uri } = await Print.printToFileAsync({ html });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Your weekly reflection' });
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'PDF export failed.' };
  }
}
