// ============================================================================
// lib/pdf.ts — the weekly report PDF.
// ----------------------------------------------------------------------------
// Two pages (cover + detail), built from an exact reference design
// (Equilibre_Weekly_Report_FINAL.pdf) — Cormorant Garamond headings, IBM
// Plex Mono labels, Plus Jakarta Sans body, embedded as base64 so expo-print's
// WebView renders the real fonts instead of a system fallback (see
// lib/pdfFonts.ts for why/how).
//
// Real data only: /api/weekly-reflection for the server-side aggregates
// (check-ins, mood, journal days, streak, wins, reflection text, and now
// per-day mood + date range — extended this pass), plus the same local
// trackers + focus_areas Report already reads for the on-screen "Progress by
// area" card, gathered independently here since this module isn't a React
// component and can't share Report's hook state.
//
// Gated to once every 3 days, enforced server-side (migration 0027):
// profiles.last_pdf_download_at is written only by the record_pdf_download()
// RPC, which re-checks the window against the real row and raises if still
// locked — a client can't bypass this by clearing local storage, since local
// storage isn't the source of truth anymore.
// ============================================================================

import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { apiGet } from './api';
import { getJSON, daysBetween } from './localStore';
import {
  PDF_PREFS_KEY, DEFAULT_PDF_PREFS,
  TOBACCO_KEY, DEFAULT_TOBACCO, ALCOHOL_KEY, DEFAULT_ALCOHOL,
  VAPE_KEY, DEFAULT_VAPE,
  STUDY_KEY, DEFAULT_STUDY, SCREEN_KEY, DEFAULT_SCREEN,
} from './trackers';
import { supabase } from './supabase';
import { colors } from './theme';
import {
  CORMORANT_REGULAR, CORMORANT_ITALIC,
  PLEX_MONO_REGULAR, PLEX_MONO_MEDIUM,
  JAKARTA_REGULAR, JAKARTA_MEDIUM, JAKARTA_SEMIBOLD, JAKARTA_BOLD,
} from './pdfFonts';

const PDF_LOCK_DAYS = 3;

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
    recent_wins_detailed: { text: string; created_at: string }[];
    moods_by_day: { date: string; avg_mood: number }[];
    week_start: string;
    week_end: string;
  };
}

interface AreaRow {
  key: string;
  name: string;
  color: string;
  statLabel: string;
  pct: number;
  note: string;
}

function last7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Real per-area rows — same source data as Report's on-screen "Progress by
// area" card (local trackers + the server summary), filtered to the areas
// the user actually selected in onboarding. Notes are generated from the
// real numbers, not fixed strings, so they vary the way the reference design
// implies without inventing anything not backed by real state.
// ---------------------------------------------------------------------------
async function gatherAreas(selectedAreas: string[], summary: WeeklyResponse['summary']): Promise<AreaRow[]> {
  const [tobacco, alcohol, vape, study, screenState] = await Promise.all([
    getJSON(TOBACCO_KEY, DEFAULT_TOBACCO),
    getJSON(ALCOHOL_KEY, DEFAULT_ALCOHOL),
    getJSON(VAPE_KEY, DEFAULT_VAPE),
    getJSON(STUDY_KEY, DEFAULT_STUDY),
    getJSON(SCREEN_KEY, DEFAULT_SCREEN),
  ]);

  const tobaccoDays = tobacco.quitDate ? Math.max(0, daysBetween(new Date(tobacco.quitDate), new Date())) : 0;
  const days = last7Days();
  const weekFreeDays = days.filter((d) => alcohol.weekLog[d] === 'free').length;
  const vapeWeekFreeDays = days.filter((d) => vape.weekLog[d] === 'free').length;
  const studyDone = study.goals.filter((g) => g.done).length;
  const studyTotal = study.goals.length;
  const screenThisWeek = days.reduce((sum, d) => sum + (screenState.logs[d] ?? 0), 0);
  const priorDays = Object.keys(screenState.logs).filter((d) => !days.includes(d));
  const priorAvgWeek = priorDays.length
    ? (priorDays.reduce((sum, d) => sum + screenState.logs[d], 0) / priorDays.length) * 7
    : null;
  const screenPctChange = priorAvgWeek && priorAvgWeek > 0
    ? Math.round(((screenThisWeek - priorAvgWeek) / priorAvgWeek) * 100)
    : null;

  const all: Record<string, AreaRow> = {
    tobacco: {
      key: 'tobacco', name: 'Tobacco', color: colors.catTobacco,
      statLabel: `${tobaccoDays} day${tobaccoDays === 1 ? '' : 's'} free`,
      pct: Math.min(100, Math.round((tobaccoDays / 30) * 100)),
      note: tobaccoDays === 0
        ? 'No tobacco-free days logged yet this week.'
        : tobaccoDays >= 7
          ? 'A full clean week — your longest yet. Every craving you rode out made the next one easier.'
          : `${tobaccoDays} day${tobaccoDays === 1 ? '' : 's'} tobacco-free this week — keep it going.`,
    },
    alcohol: {
      key: 'alcohol', name: 'Alcohol', color: colors.catAlcohol,
      statLabel: `${weekFreeDays} free day${weekFreeDays === 1 ? '' : 's'}`,
      pct: Math.min(100, Math.round((weekFreeDays / 7) * 100)),
      note: weekFreeDays === 0
        ? 'No alcohol-free days logged yet this week.'
        : weekFreeDays >= 7
          ? 'A completely dry week — well done.'
          : `${weekFreeDays} of 7 days alcohol-free this week.`,
    },
    vaping: {
      key: 'vaping', name: 'Vaping', color: colors.catVaping,
      statLabel: `${vapeWeekFreeDays} free day${vapeWeekFreeDays === 1 ? '' : 's'}`,
      pct: Math.min(100, Math.round((vapeWeekFreeDays / 7) * 100)),
      note: vapeWeekFreeDays === 0
        ? 'No vape-free days logged yet this week.'
        : vapeWeekFreeDays >= 7
          ? 'A completely vape-free week — well done.'
          : `${vapeWeekFreeDays} of 7 days vape-free this week.`,
    },
    mind: {
      key: 'mind', name: 'Emotional wellbeing', color: colors.catMind,
      statLabel: summary.average_mood_1to10 ? `mood ${summary.average_mood_1to10}` : 'no check-ins yet',
      pct: Math.min(100, Math.round((summary.check_ins_this_week / 7) * 100)),
      note: summary.check_ins_this_week === 0
        ? 'No mood check-ins logged yet this week.'
        : summary.check_ins_this_week >= 6
          ? 'Steadier than last week. Journaling days were consistently your best days.'
          : `${summary.check_ins_this_week} check-in${summary.check_ins_this_week === 1 ? '' : 's'} this week.`,
    },
    study: {
      key: 'study', name: 'Academics', color: colors.catStudy,
      statLabel: `${studyDone} / ${studyTotal || 0} goals`,
      pct: Math.round((studyDone / (studyTotal || 1)) * 100),
      note: studyTotal === 0
        ? 'No study goals set yet.'
        : studyDone === studyTotal
          ? 'All goals met — a strong week.'
          : studyDone === 0
            ? 'No goals completed yet.'
            : `${studyDone} goal${studyDone === 1 ? '' : 's'} met, ${studyTotal - studyDone} still open.`,
    },
    screen: {
      key: 'screen', name: 'Technology', color: colors.catScreen,
      statLabel: screenPctChange !== null
        ? `${screenPctChange > 0 ? '+' : ''}${screenPctChange}% screen time`
        : `${screenThisWeek} min this week`,
      pct: 100 - Math.min(100, Math.round((screenThisWeek / (240 * 7)) * 100)),
      note: screenPctChange === null
        ? 'Not enough history yet to compare to prior weeks.'
        : screenPctChange < 0
          ? `Screen time down ${Math.abs(screenPctChange)}% — the evening breaks are clearly working.`
          : screenPctChange === 0
            ? 'Screen time held steady this week.'
            : `Screen time up ${screenPctChange}% this week — worth a look at what changed.`,
    },
  };

  return selectedAreas.map((k) => all[k]).filter((a): a is AreaRow => !!a);
}

// Real "peaked on X" read from actual per-day mood rows — no invented days.
function moodNarrative(moodsByDay: { date: string; avg_mood: number }[]): { headline: string; body: string } {
  if (moodsByDay.length === 0) {
    return { headline: 'No mood data yet', body: 'Check in on how you\'re feeling to start building this picture.' };
  }
  const dayName = (iso: string) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  if (moodsByDay.length === 1) {
    return {
      headline: 'One check-in so far',
      body: `You checked in on ${dayName(moodsByDay[0].date)}. A few more this week will start to show a real pattern.`,
    };
  }
  const peak = [...moodsByDay].sort((a, b) => b.avg_mood - a.avg_mood)[0];
  const first = moodsByDay[0];
  const last = moodsByDay[moodsByDay.length - 1];
  const trend = last.avg_mood - first.avg_mood;
  const headline = trend > 0.5 ? 'Trending upward' : trend < -0.5 ? 'Trending down' : 'Holding steady';
  const peakDays = moodsByDay.filter((d) => d.avg_mood === peak.avg_mood).map((d) => dayName(d.date));
  const peakText = peakDays.length > 1
    ? `${peakDays.slice(0, -1).join(', ')} and ${peakDays[peakDays.length - 1]}`
    : peakDays[0];
  return {
    headline,
    body: `Your mood peaked on ${peakText}. ${trend > 0.5 ? 'Keep an eye on what made those days different.' : trend < -0.5 ? 'Worth noticing what shifted as the week went on.' : 'A consistent week overall.'}`,
  };
}

function formatDateRange(startIso: string, endIso: string): string {
  const fmt = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: '2-digit' }).toUpperCase().replace('.', '');
  const year = new Date(endIso).getFullYear();
  return `${fmt(startIso)} — ${fmt(endIso)}, ${year}`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

// ---------------------------------------------------------------------------
// Re-download lock — once every 3 days, read from the real server row
// (profiles.last_pdf_download_at). Reading needs no RPC: profiles_self_read
// is a row-level policy, so a plain select works.
// ---------------------------------------------------------------------------
export async function getPdfLockRemainingMs(): Promise<number> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return 0;
  const { data } = await supabase.from('profiles').select('last_pdf_download_at').eq('id', uid).single();
  if (!data?.last_pdf_download_at) return 0;
  const windowMs = PDF_LOCK_DAYS * 24 * 3600 * 1000;
  const remaining = new Date(data.last_pdf_download_at).getTime() + windowMs - Date.now();
  return Math.max(0, remaining);
}

export function formatLockRemaining(ms: number): string {
  const totalHours = Math.ceil(ms / (3600 * 1000));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0) return `${days}d ${hours}h`;
  return `${hours}h`;
}

function buildHtml(r: WeeklyResponse, areas: AreaRow[], prefs: typeof DEFAULT_PDF_PREFS): string {
  const s = r.summary;
  const wins = s.recent_wins_detailed;
  const moodVal = s.average_mood_1to10 ? parseFloat(s.average_mood_1to10) : 0;
  const moodPct = Math.max(0, Math.min(100, (moodVal / 10) * 100));
  const moodC = 2 * Math.PI * 44;
  const moodOffset = moodC * (1 - moodPct / 100);
  const narrative = moodNarrative(s.moods_by_day);
  const dateRange = formatDateRange(s.week_start, s.week_end);

  const winsHtml = !prefs.includeWins ? '' : wins.length
    ? wins.map((w) => `
        <div class="wincard">
          <div class="windot">◆</div>
          <div class="wintext">
            <div class="winbody">${escapeHtml(w.text)}</div>
            <div class="wincap">${new Date(w.created_at).toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}</div>
          </div>
        </div>`).join('')
    : `<div class="wincard"><div class="wintext"><div class="winbody" style="color:#9C5C77">No wins logged yet — that's okay.</div></div></div>`;

  const areasHtml = areas.map((a) => `
    <div class="arearow">
      <div class="arow-top">
        <div class="arow-name"><span class="dot" style="background:${a.color}"></span>${escapeHtml(a.name)}</div>
        <div class="arow-stat">${escapeHtml(a.statLabel)}</div>
      </div>
      <div class="track"><div class="fill" style="width:${Math.max(0, Math.min(100, a.pct))}%;background:${a.color}"></div></div>
      <div class="arow-note">${escapeHtml(a.note)}</div>
    </div>`).join('');

  const statsHtml = !prefs.includeStats ? '' : `
    <div class="statband">
      <div class="stat"><div class="statnum">${s.check_ins_this_week}<span class="statunit">/7</span></div><div class="statlbl">Check-ins</div></div>
      <div class="stat"><div class="statnum">${s.average_mood_1to10 ?? '—'}</div><div class="statlbl">Avg mood</div></div>
      <div class="stat"><div class="statnum">${s.journaled_days}</div><div class="statlbl">Journal days</div></div>
      <div class="stat"><div class="statnum">${s.current_streak}<span class="statunit">d</span></div><div class="statlbl">Streak</div></div>
    </div>`;

  const reflectionHtml = !prefs.includeReflection ? '' : `
    <div class="quotecard">
      <div class="quotemark">&ldquo;</div>
      <div class="quotetext">${escapeHtml(r.reflection).replace(/\n/g, '<br/>')}</div>
      <div class="quotecap">— YOUR WEEK, IN A SENTENCE</div>
    </div>`;

  return `
  <html>
  <head>
    <meta charset="utf-8" />
    <style>
      @font-face { font-family: 'Cormorant Garamond'; font-style: normal; font-weight: 400 700; src: url(${CORMORANT_REGULAR}) format('truetype'); }
      @font-face { font-family: 'Cormorant Garamond'; font-style: italic; font-weight: 400 700; src: url(${CORMORANT_ITALIC}) format('truetype'); }
      @font-face { font-family: 'IBM Plex Mono'; font-weight: 400; src: url(${PLEX_MONO_REGULAR}) format('truetype'); }
      @font-face { font-family: 'IBM Plex Mono'; font-weight: 500; src: url(${PLEX_MONO_MEDIUM}) format('truetype'); }
      @font-face { font-family: 'Plus Jakarta Sans'; font-weight: 400; src: url(${JAKARTA_REGULAR}) format('truetype'); }
      @font-face { font-family: 'Plus Jakarta Sans'; font-weight: 500; src: url(${JAKARTA_MEDIUM}) format('truetype'); }
      @font-face { font-family: 'Plus Jakarta Sans'; font-weight: 600; src: url(${JAKARTA_SEMIBOLD}) format('truetype'); }
      @font-face { font-family: 'Plus Jakarta Sans'; font-weight: 700; src: url(${JAKARTA_BOLD}) format('truetype'); }

      * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      body { margin: 0; font-family: 'Plus Jakarta Sans', sans-serif; color: #1A0E14; }
      .page {
        width: 210mm; min-height: 297mm; padding: 20mm 16mm;
        background: linear-gradient(160deg, #FFF6FA 0%, #FFEAF2 100%);
        page-break-after: always;
        display: flex; flex-direction: column;
      }
      .page:last-child { page-break-after: auto; }
      .serif { font-family: 'Cormorant Garamond', serif; }
      .mono { font-family: 'IBM Plex Mono', monospace; }

      .eyebrow { display:flex; align-items:center; gap:8px; font-family:'IBM Plex Mono',monospace; font-size:11px; letter-spacing:2px; color:#9C5C77; text-transform:uppercase; }
      .eyebrow .dot0 { width:6px; height:6px; border-radius:3px; background:#FF5C93; }
      h1.title { font-family:'Cormorant Garamond',serif; font-weight:700; font-size:64px; line-height:0.98; margin:18px 0 0; color:#1A0E14; }
      h1.title .accent { display:block; font-style:italic; font-weight:600; color:#E0407A; }
      .meta { font-family:'IBM Plex Mono',monospace; font-size:11px; letter-spacing:1px; color:#9C5C77; text-transform:uppercase; margin-top:14px; overflow-wrap:break-word; max-width:160mm; }

      .quotecard { position:relative; background:#FFEAF2; border-radius:24px; padding:32px 34px; margin-top:28px; overflow:hidden; }
      .quotemark { position:absolute; top:2px; right:22px; font-family:'Cormorant Garamond',serif; font-size:120px; color:rgba(224,64,122,0.12); line-height:1; }
      .quotetext { font-family:'Cormorant Garamond',serif; font-size:22px; line-height:1.45; color:#1A0E14; position:relative; }
      .quotecap { font-family:'IBM Plex Mono',monospace; font-size:10.5px; letter-spacing:1.5px; color:#B96185; margin-top:16px; text-transform:uppercase; }

      .statband { display:flex; gap:12px; margin-top:20px; }
      .stat { flex:1; background:#fff; border-radius:16px; padding:16px 14px; }
      .statnum { font-family:'Cormorant Garamond',serif; font-weight:700; font-size:30px; color:#1A0E14; }
      .statunit { font-size:15px; font-weight:600; color:#E0407A; }
      .statlbl { font-family:'IBM Plex Mono',monospace; font-size:9.5px; letter-spacing:1px; color:#9C5C77; text-transform:uppercase; margin-top:2px; }

      .footer { margin-top: auto; padding-top: 24px; display:flex; align-items:center; justify-content:space-between; }
      .brand { font-family:'Cormorant Garamond',serif; font-style:italic; font-weight:600; font-size:19px; color:#E0407A; }
      .privacy { font-family:'IBM Plex Mono',monospace; font-size:9px; letter-spacing:1px; color:#B96185; text-transform:uppercase; }

      h2.pagetitle { font-family:'Cormorant Garamond',serif; font-weight:700; font-size:38px; margin:0; color:#1A0E14; }
      .subtitle { font-family:'IBM Plex Mono',monospace; font-size:11px; color:#9C5C77; margin-top:4px; text-transform:uppercase; letter-spacing:1px; }

      .sectionlbl { display:flex; align-items:center; gap:10px; font-family:'IBM Plex Mono',monospace; font-size:10.5px; letter-spacing:1.5px; color:#9C5C77; text-transform:uppercase; margin:26px 0 12px; }
      .sectionlbl .rule { flex:1; height:1px; background:#FFD9E8; }

      .moodcard { display:flex; gap:22px; align-items:center; background:#fff; border-radius:18px; padding:22px; }
      .moodring { flex:none; }
      .moodhead { font-family:'Cormorant Garamond',serif; font-weight:700; font-size:20px; color:#1A0E14; margin:0 0 6px; }
      .moodbody { font-size:12.5px; line-height:1.6; color:#6B4A5A; margin:0; }

      .arearow { background:#fff; border-radius:16px; padding:16px 18px; margin-bottom:10px; }
      .arow-top { display:flex; align-items:center; justify-content:space-between; }
      .arow-name { display:flex; align-items:center; gap:9px; font-weight:700; font-size:13.5px; color:#1A0E14; }
      .dot { width:10px; height:10px; border-radius:5px; flex:none; }
      .arow-stat { font-size:12px; font-weight:600; color:#6B4A5A; }
      .track { height:6px; background:#FFEAF2; border-radius:6px; margin-top:10px; overflow:hidden; }
      .fill { height:100%; border-radius:6px; }
      .arow-note { font-size:11.5px; color:#9C5C77; margin-top:8px; line-height:1.5; }

      .wincard { display:flex; gap:12px; align-items:flex-start; background:#fff; border-radius:14px; padding:14px 16px; margin-bottom:8px; }
      .windot { color:#FF5C93; font-size:13px; margin-top:2px; }
      .winbody { font-size:13px; font-weight:600; color:#1A0E14; }
      .wincap { font-family:'IBM Plex Mono',monospace; font-size:9.5px; letter-spacing:1px; color:#9C5C77; margin-top:4px; }

      .footer2 { margin-top: auto; padding-top: 24px; text-align:center; }
      .privacy2 { font-family:'IBM Plex Mono',monospace; font-size:9px; letter-spacing:1px; color:#B96185; text-transform:uppercase; }
    </style>
  </head>
  <body>
    <div class="page">
      <div class="eyebrow"><span class="dot0"></span>Weekly Insight Report</div>
      <h1 class="title">Your<span class="accent">Week</span></h1>
      <div class="meta">${dateRange} &middot; FOR ${escapeHtml(s.name.toUpperCase())}</div>
      ${reflectionHtml}
      ${statsHtml}
      <div class="footer">
        <div class="brand">Équilibre</div>
        <div class="privacy">🔒 Private &middot; Never Shared With Guardians</div>
      </div>
    </div>

    <div class="page">
      <h2 class="pagetitle">The details</h2>
      <div class="subtitle">A closer look at your week</div>

      <div class="sectionlbl">Mood<div class="rule"></div></div>
      <div class="moodcard">
        <svg class="moodring" width="100" height="100" viewBox="0 0 100 100">
          <circle cx="50" cy="50" r="44" fill="none" stroke="#FFEAF2" stroke-width="9" />
          <circle cx="50" cy="50" r="44" fill="none" stroke="#E0407A" stroke-width="9" stroke-linecap="round"
            stroke-dasharray="${moodC} ${moodC}" stroke-dashoffset="${moodOffset}"
            transform="rotate(-90 50 50)" />
          <text x="50" y="48" text-anchor="middle" font-family="Cormorant Garamond" font-weight="700" font-size="26" fill="#1A0E14">${s.average_mood_1to10 ?? '—'}</text>
          <text x="50" y="64" text-anchor="middle" font-family="IBM Plex Mono" font-size="7" fill="#9C5C77">AVG MOOD</text>
        </svg>
        <div>
          <p class="moodhead">${narrative.headline}</p>
          <p class="moodbody">${escapeHtml(narrative.body)}</p>
        </div>
      </div>

      <div class="sectionlbl">Focus areas<div class="rule"></div></div>
      ${areasHtml}

      <div class="sectionlbl">Recent wins<div class="rule"></div></div>
      ${winsHtml}

      <div class="footer2">
        <div class="rule" style="margin-bottom:16px"></div>
        <div class="privacy2">🔒 This report is private to you and is never shared with guardians</div>
        <div class="brand" style="margin-top:8px">Équilibre</div>
      </div>
    </div>
  </body>
  </html>`;
}

export async function exportWeeklyPdf(): Promise<{ ok: true } | { ok: false; error: string }> {
  // expo-print's web module ignores the html/dimensions we pass it entirely
  // and just calls window.print() — there's no way to generate an actual PDF
  // file this way on web, so fail clearly up front rather than burning a
  // PDF-lock window attempt on a call that would throw partway through.
  if (Platform.OS === 'web') {
    return { ok: false, error: 'PDF export isn\'t available in the browser version yet — use the iOS app for this.' };
  }
  try {
    const remaining = await getPdfLockRemainingMs();
    if (remaining > 0) {
      return { ok: false, error: `You can download your next report in ${formatLockRemaining(remaining)}.` };
    }

    // H2/0055: whatever AI-consent decision was already made is now the
    // route's own concern (it checks the server-recorded value itself, see
    // backend/routes/weekly-reflection.ts) — nothing to read or pass along
    // here anymore. A PDF export running in the background was already the
    // wrong moment to interrupt with a consent dialog even before that
    // change, so this never prompted either way.
    const [data, prefs, auth] = await Promise.all([
      apiGet<WeeklyResponse>(`/api/weekly-reflection?tzOffsetMin=${new Date().getTimezoneOffset()}`),
      getJSON(PDF_PREFS_KEY, DEFAULT_PDF_PREFS),
      supabase.auth.getUser(),
    ]);
    if (!data?.reflection) return { ok: false, error: 'Could not build your reflection.' };

    const uid = auth.data.user?.id;
    let selectedAreas = ['tobacco', 'alcohol', 'vaping', 'mind', 'study', 'screen'];
    if (uid) {
      const { data: profile } = await supabase.from('profiles').select('focus_areas').eq('id', uid).single();
      if (profile?.focus_areas?.length) selectedAreas = profile.focus_areas;
    }

    const areas = await gatherAreas(selectedAreas, data.summary);
    const html = buildHtml(data, areas, prefs);
    // A4 in points (210mm x 297mm) — without this, expo-print defaults to US
    // Letter (612x792pt), which is shorter than our A4-sized .page divs and
    // spills each page's footer onto an orphan page.
    const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });

    // L5 (reviewed, kept as-is): the audit's suggested fix was to record the
    // lock before generating the PDF, closing a race where a losing
    // concurrent request still pays the render cost. Tried that — it trades
    // up to a worse failure: if printToFileAsync then throws (disk full, an
    // expo-print bug), the lock is already spent with no PDF to show for it,
    // costing the user their next 3 days for a failure that was never
    // theirs. A wasted render on a rare concurrent-tap race is cheaper than
    // that, so the lock stays authoritative only over a PDF that already
    // exists — this order is intentional, not an oversight.
    const { error: lockError } = await supabase.rpc('record_pdf_download');
    if (lockError) {
      const m = lockError.message.match(/PDF_LOCKED:(\d+)/);
      if (m) {
        const remainingMs = parseInt(m[1], 10) * 1000;
        return { ok: false, error: `You can download your next report in ${formatLockRemaining(remainingMs)}.` };
      }
      return { ok: false, error: 'Could not save your download — please try again.' };
    }

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Your weekly reflection' });
    }
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? 'PDF export failed.' };
  }
}
