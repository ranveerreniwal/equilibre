// ============================================================================
// app/report.tsx — Weekly report (ORIGINAL.html #s-report). Overall
// balance %, progress by area, this week's activity, an insight, PDF export
// (lib/pdf.ts). A rolling trailing-7-days window, not calendar weeks — no
// manual reset needed.
// ============================================================================

import React, { useCallback, useState } from 'react';
import { View, ScrollView, Platform, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { useTheme } from '../lib/ThemeProvider';
import { Text, Card, Mini, Button, BackButton, SectionLabel, CheckItem } from '../lib/ui';
import { Icon } from '../lib/icons';
import { colors, typography } from '../lib/theme';
import { useFeedback } from '../lib/useFeedback';
import { useProfile } from '../lib/useProfile';
import { useLocalState, daysBetween } from '../lib/localStore';
import {
  TOBACCO_KEY, DEFAULT_TOBACCO, ALCOHOL_KEY, DEFAULT_ALCOHOL,
  VAPE_KEY, DEFAULT_VAPE,
  STUDY_KEY, DEFAULT_STUDY, SCREEN_KEY, DEFAULT_SCREEN,
  PDF_PREFS_KEY, DEFAULT_PDF_PREFS,
} from '../lib/trackers';
import { exportWeeklyPdf, getPdfLockRemainingMs, formatLockRemaining } from '../lib/pdf';
import { apiGet } from '../lib/api';
import { listRecentMoodEntries, listJournal } from '../lib/actions';
import { detectPatterns } from '../lib/patternInsights';
import { MoodTrend, MoodEntry } from '../lib/MoodTrend';
import { getAiConsent } from '../lib/aiConsent';
import { ScreenEnter } from '../lib/ScreenEnter';

const ALL_AREA_KEYS = ['tobacco', 'alcohol', 'vaping', 'mind', 'study', 'screen'];

function last7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}

interface WeeklySummary {
  check_ins_this_week: number;
  average_mood_1to10: string | null;
  journaled_days: number;
  current_streak: number;
  recent_wins: string[];
}

export default function ReportScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const { show, Feedback } = useFeedback();
  const { profile } = useProfile();

  const [tobacco] = useLocalState(TOBACCO_KEY, DEFAULT_TOBACCO);
  const [alcohol] = useLocalState(ALCOHOL_KEY, DEFAULT_ALCOHOL);
  const [vape] = useLocalState(VAPE_KEY, DEFAULT_VAPE);
  const [study] = useLocalState(STUDY_KEY, DEFAULT_STUDY);
  const [screenState] = useLocalState(SCREEN_KEY, DEFAULT_SCREEN);
  const [summary, setSummary] = useState<WeeklySummary | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfPrefs, setPdfPrefs] = useLocalState(PDF_PREFS_KEY, DEFAULT_PDF_PREFS);
  const [pdfLockMs, setPdfLockMs] = useState(0);
  const [patterns, setPatterns] = useState<string[]>([]);
  const [moodEntries, setMoodEntries] = useState<MoodEntry[]>([]);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState(false);

  function togglePdfSection(key: keyof typeof pdfPrefs) {
    const onCount = Object.values(pdfPrefs).filter(Boolean).length;
    if (pdfPrefs[key] && onCount <= 1) {
      show('Keep at least one section in your PDF', 'error');
      return;
    }
    setPdfPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  const load = useCallback(async () => {
    // H2: reads whatever AI-consent choice was already made (Mind screen /
    // Journal are the interactive moments that ask); this summary view never
    // prompts on its own, it just respects the existing decision.
    const { granted: aiConsent } = await getAiConsent();
    const res = await apiGet<{ summary: WeeklySummary }>(`/api/weekly-reflection?tzOffsetMin=${new Date().getTimezoneOffset()}&aiConsent=${aiConsent}`);
    setSummaryError(!res?.summary);
    if (res?.summary) setSummary(res.summary);
    setLoadingSummary(false);
    setPdfLockMs(await getPdfLockRemainingMs());
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Pattern insights (lib/patternInsights.ts) — a 30-day window so there's
  // a real chance of clearing each detector's data threshold; the weekly
  // report itself still only shows the trailing 7 days everywhere else.
  const loadPatterns = useCallback(async () => {
    const [moodsRes, journalRes] = await Promise.all([
      listRecentMoodEntries(30),
      listJournal(),
    ]);
    setMoodEntries(moodsRes.ok ? moodsRes.data : []);
    setPatterns(detectPatterns({
      moods: moodsRes.ok ? moodsRes.data : [],
      journalEntries: journalRes.ok ? journalRes.data : [],
      alcoholWeekLog: alcohol.weekLog,
    }));
  }, [alcohol.weekLog]);
  useFocusEffect(useCallback(() => { loadPatterns(); }, [loadPatterns]));

  const tobaccoDays = tobacco.quitDate ? Math.max(0, daysBetween(new Date(tobacco.quitDate), new Date())) : 0;
  const tobaccoPct = Math.min(100, Math.round((tobaccoDays / 30) * 100));
  const weekFreeDays = last7Days().filter((d) => alcohol.weekLog[d] === 'free').length;
  const alcoholPct = Math.min(100, Math.round((weekFreeDays / 7) * 100));
  const vapeWeekFreeDays = last7Days().filter((d) => vape.weekLog[d] === 'free').length;
  const vapingPct = Math.min(100, Math.round((vapeWeekFreeDays / 7) * 100));
  const studyPct = Math.round((study.goals.filter((g) => g.done).length / (study.goals.length || 1)) * 100);
  const screenMinutesThisWeek = last7Days().reduce((sum, d) => sum + (screenState.logs[d] ?? 0), 0);
  const screenPct = 100 - Math.min(100, Math.round((screenMinutesThisWeek / (240 * 7)) * 100));
  // Real weekly mood check-in count from the server (checkins.mood rows this
  // week), not just "did you tap a mood face once, ever" — was a flat 0/100.
  const mindPct = summary ? Math.min(100, Math.round((summary.check_ins_this_week / 7) * 100)) : 0;

  const areasByKey: Record<string, { name: string; pct: number; icon: 'tobacco' | 'alcohol' | 'vape' | 'mind' | 'academics' | 'screen'; color: string }> = {
    tobacco: { name: 'Tobacco', pct: tobaccoPct, icon: 'tobacco', color: colors.catTobacco },
    alcohol: { name: 'Alcohol', pct: alcoholPct, icon: 'alcohol', color: colors.catAlcohol },
    vaping: { name: 'Vaping', pct: vapingPct, icon: 'vape', color: colors.catVaping },
    mind: { name: 'Emotional wellbeing', pct: mindPct, icon: 'mind', color: colors.catMind },
    study: { name: 'Academics', pct: studyPct, icon: 'academics', color: colors.catStudy },
    screen: { name: 'Technology', pct: screenPct, icon: 'screen', color: colors.catScreen },
  };
  // Only the focus areas the user actually selected in onboarding — matches
  // Home's tiles and the PDF export, instead of always showing all 5.
  const selectedAreaKeys = profile?.focusAreas?.length ? profile.focusAreas : ALL_AREA_KEYS;
  const areas = selectedAreaKeys.map((k) => areasByKey[k]).filter((a): a is typeof areasByKey[string] => !!a);
  const overallPct = areas.length ? Math.round(areas.reduce((a, b) => a + b.pct, 0) / areas.length) : 0;

  function insight(): string {
    // L21: sort() alone doesn't say which area wins a tie — same %
    // could pick a different "strongest"/"could use attention" area on
    // every render. Alphabetical as the tiebreaker makes it deterministic.
    const best = [...areas].sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name))[0];
    const worst = [...areas].sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name))[0];
    if (overallPct === 0) return "You haven't logged anything yet this week — even one small check-in gets this rolling.";
    return `${best.name} is your strongest area right now. ${worst.name} could use a little more attention this week — nothing dramatic, just showing up counts.`;
  }

  async function downloadPdf() {
    setPdfBusy(true);
    const res = await exportWeeklyPdf();
    setPdfBusy(false);
    if (!res.ok) return show(res.error, 'error');
    setPdfLockMs(await getPdfLockRemainingMs());
  }

  return (
    <ScreenEnter style={{ backgroundColor: palette.bg }}>
      {/* Feedback uses position:'absolute' — rendered as a sibling of the
          ScrollView, not inside it, so it stays fixed to the real screen
          instead of the ScrollView's own scrolling content. */}
      <Feedback />
      <ScrollView style={{ backgroundColor: palette.bg }} contentContainerStyle={styles.wrap}>
      <View style={styles.header}>
        <BackButton onPress={() => router.back()} />
        <Icon name="trend" size={22} color={palette.text} />
        <Text style={{ fontFamily: typography.serifMedium, fontSize: 24, color: palette.text }}>This week</Text>
      </View>

      <Card variant="tint" style={{ alignItems: 'center' }}>
        <Mini>Overall balance</Mini>
        <Text style={{ fontFamily: typography.serifSemiBold, fontSize: 44, color: palette.accent }}>{overallPct}%</Text>
        <Mini>your average across your focus areas this week</Mini>
      </Card>

      <Card>
        <Mini style={{ marginBottom: 10 }}>Progress by area</Mini>
        {areas.map((a) => (
          <View key={a.name} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Icon name={a.icon} size={14} color={a.color} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: palette.text }}>{a.name}</Text>
              </View>
              <Mini>{a.pct}%</Mini>
            </View>
            <View style={{ height: 6, backgroundColor: palette.surfaceAlt, borderRadius: 6, overflow: 'hidden' }}>
              <View style={{ width: `${a.pct}%`, height: '100%', backgroundColor: a.color, borderRadius: 6 }} />
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <Mini style={{ marginBottom: 6 }}>This week's activity</Mini>
        {summary ? (
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Check-ins: {summary.check_ins_this_week}</Text>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Average mood: {summary.average_mood_1to10 ?? '—'} / 10</Text>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Journal days: {summary.journaled_days}</Text>
            <Text style={{ fontSize: 13.5, color: palette.text }}>Current streak: {summary.current_streak}</Text>
          </View>
        ) : loadingSummary ? (
          <ActivityIndicator color={palette.accent} />
        ) : summaryError ? (
          <View style={{ alignItems: 'flex-start' }}>
            <Mini style={{ marginBottom: 10 }}>Couldn't load this week's activity.</Mini>
            <Button title="Retry" variant="ghost" size="sm" onPress={load} />
          </View>
        ) : (
          <Mini>No data yet — start completing goals and challenges.</Mini>
        )}
      </Card>

      <Card>
        <Mini style={{ marginBottom: 10 }}>Mood, last 14 days</Mini>
        <MoodTrend entries={moodEntries} />
      </Card>

      <Card>
        <Mini style={{ marginBottom: 6 }}>Insight</Mini>
        <Text style={{ fontSize: 14, lineHeight: 20, color: palette.text }}>{insight()}</Text>
      </Card>

      {/* Only appears once a real pattern clears its data threshold — never
          padded with something generic when there's nothing to show yet. */}
      {patterns.length > 0 && (
        <Card variant="tint" style={{ borderColor: palette.accent }}>
          <Mini style={{ marginBottom: 6 }}>What we're noticing</Mini>
          {patterns.map((p, i) => (
            <Text key={i} style={{ fontSize: 14, lineHeight: 20, color: palette.text, marginTop: i > 0 ? 8 : 0 }}>{p}</Text>
          ))}
        </Card>
      )}

      <SectionLabel>Customize your PDF</SectionLabel>
      <Card style={{ paddingVertical: 4, paddingHorizontal: 20, marginBottom: 14 }}>
        <CheckItem label="Weekly reflection" done={pdfPrefs.includeReflection} onToggle={() => togglePdfSection('includeReflection')} />
        <CheckItem label="Stats (check-ins, mood, streak)" done={pdfPrefs.includeStats} onToggle={() => togglePdfSection('includeStats')} />
        <CheckItem label="Recent wins" done={pdfPrefs.includeWins} onToggle={() => togglePdfSection('includeWins')} />
      </Card>

      <Button
        title={
          Platform.OS === 'web'
            ? 'PDF export not available on web'
            : pdfLockMs > 0 ? `Available again in ${formatLockRemaining(pdfLockMs)}` : "Download this week's report (PDF)"
        }
        icon="trend"
        onPress={downloadPdf}
        loading={pdfBusy}
        disabled={Platform.OS === 'web' || pdfLockMs > 0}
      />
      <Mini style={{ textAlign: 'center', marginTop: 8 }}>
        {Platform.OS === 'web'
          ? 'PDF export needs the iOS app — it isn\'t supported in the browser yet.'
          : pdfLockMs > 0
            ? "You can download a new report once every 3 days."
            : "Your report covers the last 7 days and rebuilds from what you actually do in the app."}
      </Mini>
      </ScrollView>
    </ScreenEnter>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 20, paddingTop: 60, paddingBottom: 110 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
});
